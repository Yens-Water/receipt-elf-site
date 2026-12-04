(() => {
  'use strict';

  const maxItems = 5;
  const maxTotal = 999999999n;
  const whole = new Intl.NumberFormat('zh-TW');
  const unit = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
  const taipeiDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' });
  const taxLabels = { standard: '應稅', zero: '零稅率', exempt: '免稅' };
  const invoiceTypes = {
    two: {
      title: '二聯式',
      basis: 'gross',
      request: `您好，這筆交易會開立二聯式發票。若希望發票上載明姓名或地址，請回覆需要的欄位，謝謝！

買受人姓名（選填）：
買受人地址（選填）：`
    },
    three: {
      title: '三聯式',
      basis: 'net',
      request: `您好，開立三聯式發票前，想請您確認以下資料，謝謝！

公司抬頭（公司或工作室全名）：
統一編號（8 位數字）：
開票品項（請逐項列出）：
總金額（請註明含稅或未稅）：
買受人地址（如需載明）：`
    }
  };
  const monthNames = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  const amountPlaces = '億仟佰拾萬仟佰拾元';
  const amountDigits = '零壹貳參肆伍陸柒捌玖';

  function periodStartIndex(month) {
    return Math.floor((month - 1) / 2) * 2;
  }

  function roundRatio(numerator, denominator) {
    return (2n * numerator + denominator) / (2n * denominator);
  }

  function taxTotals(amount, basis, taxType) {
    const grossInput = basis === 'gross';
    // The general VAT rate is 5%. An amount inclusive of VAT contains 1/21 VAT.
    const tax = taxType === 'standard' ? roundRatio(amount, grossInput ? 21n : 20n) : 0n;
    return {
      tax,
      net: grossInput ? amount - tax : amount,
      gross: grossInput ? amount : amount + tax
    };
  }

  function invoiceLines(items, basis, paperBasis, taxType) {
    if (basis === paperBasis || taxType !== 'standard') return items;
    let inputToDate = 0n;
    let outputToDate = 0n;
    return items.map(item => {
      if (item.amount === null) return { ...item, price: null };
      inputToDate += item.amount;
      const nextOutput = taxTotals(inputToDate, basis, taxType)[paperBasis];
      // Apply invoice-level rounding while keeping the displayed rows additive.
      const amount = nextOutput - outputToDate;
      outputToDate = nextOutput;
      const cents = roundRatio(amount * 100000n, item.quantityMillis);
      return { ...item, amount, price: Number(cents) / 100 };
    });
  }

  function validUBN(value) {
    if (!/^\d{8}$/.test(value)) return false;
    const weights = [1, 2, 1, 2, 1, 2, 4, 1];
    const sum = weights.reduce((total, weight, index) => {
      const product = Number(value[index]) * weight;
      return total + Math.floor(product / 10) + product % 10;
    }, 0);
    return sum % 5 === 0 || (value[6] === '7' && (sum + 1) % 5 === 0);
  }

  function connect(root, uppercaseAmount) {
    const form = root.querySelector('form');
    const fields = form.elements;
    const steps = [...root.querySelectorAll('[data-invoice-step]')];
    const indicators = [...root.querySelectorAll('[data-invoice-progress]')];
    const typeButtons = [...root.querySelectorAll('[data-invoice-type]')];
    const request = root.querySelector('#invoice-request');
    const requestMessage = request.querySelector('#invoice-request-message');
    const copyStatus = request.querySelector('#invoice-copy-status');
    const startButton = request.querySelector('[data-invoice-start]');
    const items = root.querySelector('[data-invoice-items]');
    const itemTemplate = root.querySelector('[data-invoice-item-template]');
    const addButton = root.querySelector('[data-add-item]');
    const itemCount = root.querySelector('#invoice-item-count');
    const formTitle = root.querySelector('#invoice-form-title');
    const businessField = root.querySelector('[data-business-only]');
    const ubnError = root.querySelector('#invoice-ubn-error');
    const buyerLabel = root.querySelector('[data-buyer-label]');
    const error = root.querySelector('[data-invoice-error]');
    const paper = root.querySelector('.invoice-paper');
    const paperViewport = root.querySelector('#invoice-paper-viewport');
    const paperFrame = paper.parentElement;
    const zoom = root.querySelector('[data-invoice-zoom]');
    const paperFields = Object.fromEntries([...paper.querySelectorAll('[data-paper]')].map(field => [field.dataset.paper, field]));
    const ubnRow = paper.querySelector('[data-paper-business]');
    const tableRows = paper.querySelector('[data-invoice-paper-rows]');
    const periodMismatch = root.querySelector('[data-invoice-period-mismatch]');
    const conversionNote = root.querySelector('[data-invoice-conversion]');
    const calculator = Object.fromEntries([...root.querySelectorAll('[data-calc]')].map(field => [field.dataset.calc, field]));
    let step = 'choice';
    let selectedType;
    let type;
    const openedOn = taipeiDate.format(new Date());
    const [openingYear, openingMonth] = openedOn.split('-').map(Number);
    const firstPeriodMonth = periodStartIndex(openingMonth);
    const yearDigits = '○一二三四五六七八九';
    const periodYear = [...String(openingYear - 1911)].map(digit => yearDigits[Number(digit)]).join('');
    paperFields.period.textContent = periodYear + '年' + monthNames[firstPeriodMonth] + '、' + monthNames[firstPeriodMonth + 1] + '月份';
    fields.date.value = openedOn;

    function focus() {
      steps.find(panel => panel.dataset.invoiceStep === step).querySelector('h2').focus();
    }

    function showStep(name, moveFocus = true) {
      step = name;
      for (const panel of steps) panel.hidden = panel.dataset.invoiceStep !== name;
      for (const indicator of indicators) {
        if (indicator.dataset.invoiceProgress === name) indicator.setAttribute('aria-current', 'step');
        else indicator.removeAttribute('aria-current');
      }
      if (moveFocus) focus();
    }

    function fitPaper() {
      const width = paper.offsetWidth;
      const available = Math.floor(paperViewport.getBoundingClientRect().width);
      if (!width || !available) return;
      zoom.hidden = width <= available;
      if (zoom.hidden) zoom.setAttribute('aria-pressed', 'false');
      const enlarged = zoom.getAttribute('aria-pressed') === 'true';
      const scale = enlarged ? 1 : Math.min(1, available / width);
      paperFrame.style.width = width * scale + 'px';
      paperFrame.style.height = Math.ceil(paper.offsetHeight * scale) + 'px';
      paper.style.transform = 'scale(' + scale + ')';
    }

    const paperResize = new ResizeObserver(() => requestAnimationFrame(fitPaper));
    paperResize.observe(paperViewport);
    paperResize.observe(paper);
    zoom.addEventListener('click', () => {
      const enlarged = zoom.getAttribute('aria-pressed') !== 'true';
      zoom.setAttribute('aria-pressed', String(enlarged));
      if (!enlarged) paperViewport.scrollLeft = 0;
      fitPaper();
    });

    function readItems() {
      return [...items.children].map(row => {
        const controls = Object.fromEntries([...row.querySelectorAll('[data-item]')].map(control => [control.dataset.item, control]));
        const name = controls.name.value.trim();
        const quantityChanged = controls.quantity.value && controls.quantity.value !== controls.quantity.defaultValue;
        const started = Boolean(name || controls.price.value || quantityChanged ||
          controls.price.validity.badInput || controls.quantity.validity.badInput);
        const quantity = started && controls.quantity.validity.valid ? controls.quantity.valueAsNumber : null;
        const price = controls.price.validity.valid ? controls.price.valueAsNumber : null;
        const quantityMillis = quantity === null ? 0n : BigInt(Math.round(quantity * 1000));
        const amount = quantity === null || price === null ? null
          : roundRatio(quantityMillis * BigInt(Math.round(price * 100)), 100000n);
        return {
          row, name, started, quantity, price, quantityMillis, amount
        };
      });
    }

    function updatePreview() {
      const rows = readItems();
      for (const { row, amount } of rows) row.querySelector('[data-item-amount]').value = amount === null ? '—' : whole.format(amount);
      const startedRows = rows.filter(row => row.started);
      const complete = startedRows.length > 0 && startedRows.every(row => row.amount !== null);
      const amount = startedRows.reduce((sum, row) => sum + (row.amount ?? 0n), 0n);
      const totals = complete ? taxTotals(amount, fields.basis.value, fields.tax.value) : null;
      for (const [name, output] of Object.entries(calculator)) {
        output.textContent = totals ? 'NT$ ' + whole.format(totals[name]) : '—';
      }
      const aboveLimit = totals !== null && totals.gross > maxTotal;
      error.hidden = !aboveLimit;
      error.textContent = aboveLimit ? '含稅總計超出本範例可顯示的金額（999,999,999 元）。' : '';
      drawPaper(rows, aboveLimit ? null : totals);
    }

    function updateItemControls() {
      const count = items.childElementCount;
      addButton.disabled = count >= maxItems;
      itemCount.textContent = addButton.disabled
        ? '已達 ' + maxItems + ' 列上限'
        : '目前 ' + count + ' 列，每張最多 ' + maxItems + ' 列';
      [...items.children].forEach((row, index) => {
        const name = '第 ' + (index + 1) + ' 個品項';
        row.setAttribute('aria-label', name);
        const remove = row.querySelector('[data-remove-item]');
        remove.setAttribute('aria-label', '移除' + name);
        remove.disabled = count === 1;
      });
    }

    function addItem(values = {}) {
      if (items.childElementCount >= maxItems) return;
      const row = itemTemplate.content.firstElementChild.cloneNode(true);
      for (const [key, value] of Object.entries(values)) row.querySelector('[data-item="' + key + '"]').value = value;
      items.append(row);
      return row;
    }

    function selectType(nextType) {
      const format = invoiceTypes[nextType];
      const hasPrice = [...items.querySelectorAll('[data-item="price"]')].some(input => input.value || input.validity.badInput);
      if (type !== nextType && !hasPrice) fields.basis.value = format.basis;
      type = nextType;
      const isBusiness = type === 'three';
      fields.buyer.required = isBusiness;
      fields.ubn.required = isBusiness;
      fields.ubn.disabled = !isBusiness;
      businessField.hidden = !isBusiness;
      buyerLabel.textContent = isBusiness ? '買受人公司名稱' : '買受人名稱（選填）';
      formTitle.textContent = '填寫' + format.title + '發票';
      updatePreview();
      showStep('form');
    }

    function addCell(row, text, className = '') {
      const cell = document.createElement('td');
      cell.textContent = text;
      cell.className = className;
      row.append(cell);
      return cell;
    }

    function sumRow(group, label, value, total = false) {
      const row = group.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.colSpan = 3;
      heading.className = 'invoice-sum-label';
      heading.append(label);
      row.append(heading);
      addCell(row, value, 'invoice-number invoice-filled');
      if (total) row.className = 'invoice-sum-total';
      return heading;
    }

    function drawPaperRows(rows, totals, paperBasis, taxType) {
      const group = document.createElement('tbody');
      const hasItems = rows.some(item => item.started);
      const money = key => totals ? whole.format(totals[key]) : '';
      for (let index = 0; index < maxItems; index += 1) {
        const item = rows[index];
        const row = group.insertRow();
        row.className = item?.started ? 'invoice-line has-item' : 'invoice-line';
        addCell(row, item?.name ?? '', 'invoice-filled');
        addCell(row, item?.quantity != null ? whole.format(item.quantity) : '', 'invoice-number invoice-filled');
        addCell(row, item?.price != null ? unit.format(item.price) : '', 'invoice-number invoice-filled');
        if (item?.started || !hasItems) {
          addCell(row, item?.amount != null ? whole.format(item.amount) : '', 'invoice-number invoice-filled');
        } else if (index === 0 || rows[index - 1]?.started) {
          const nextFilled = rows.findIndex((entry, position) => position > index && entry.started);
          const unused = addCell(row, '', 'invoice-unused-amount');
          unused.rowSpan = (nextFilled === -1 ? maxItems : nextFilled) - index;
          unused.style.setProperty('--blank-rows', unused.rowSpan);
          unused.setAttribute('aria-label', '空白品項金額已劃線');
        }
      }
      if (paperBasis === 'net') {
        sumRow(group, '銷售額合計', money('net'));
      }
      const taxHeading = sumRow(group, paperBasis === 'net' ? '營業稅' : '課稅別', paperBasis === 'net' ? money('tax') : '');
      if (paperBasis === 'net') taxHeading.nextElementSibling.classList.add('invoice-required-mark');
      const marks = document.createElement('span');
      marks.className = 'invoice-tax-marks';
      for (const [kind, label] of Object.entries(taxLabels)) {
        const mark = document.createElement('span');
        const optionLabel = document.createElement('span');
        optionLabel.textContent = label;
        const tick = document.createElement('span');
        tick.className = 'invoice-tax-tick invoice-filled';
        if (kind === taxType) tick.textContent = '✓';
        mark.append(optionLabel, tick);
        marks.append(mark);
      }
      const taxLabel = document.createElement('div');
      taxLabel.className = 'invoice-tax-label';
      taxLabel.append(taxHeading.textContent, marks);
      taxHeading.replaceChildren(taxLabel);
      sumRow(group, paperBasis === 'net' ? '總計' : '總計（含稅）', money('gross'), true);
      const wordsCell = addCell(group.insertRow(), '');
      wordsCell.colSpan = 4;
      wordsCell.className = 'invoice-words-cell';
      const wordsGrid = document.createElement('div');
      wordsGrid.className = 'invoice-words-grid';
      const wordsLabel = document.createElement('span');
      wordsLabel.className = 'invoice-words-label';
      wordsLabel.append('總計新臺幣', document.createElement('br'), '（中文大寫）');
      const words = document.createElement('span');
      words.className = 'visually-hidden';
      const gross = totals?.gross;
      if (gross !== undefined) words.textContent = gross === 0n ? '零元整' : uppercaseAmount(Number(gross));
      wordsGrid.append(wordsLabel, words);
      const digits = gross === undefined ? '' : String(gross).padStart(amountPlaces.length, ' ');
      [...amountPlaces].forEach((place, index) => {
        const position = document.createElement('span');
        position.className = 'invoice-amount-place';
        position.setAttribute('aria-hidden', 'true');
        const unitLabel = document.createElement('span');
        unitLabel.textContent = place;
        if (digits[index] === ' ') {
          position.classList.add('invoice-amount-unused');
        } else if (digits[index]) {
          const value = document.createElement('strong');
          value.className = 'invoice-filled invoice-required-mark';
          value.textContent = amountDigits[Number(digits[index])];
          position.append(value);
        }
        position.append(unitLabel);
        wordsGrid.append(position);
      });
      wordsCell.append(wordsGrid);

      addCell(group.rows[0], '', 'invoice-paper-notes').rowSpan = 2;
      const stamp = addCell(group.rows[2], '', 'invoice-paper-stamp');
      stamp.rowSpan = group.rows.length - 2;
      const stampLabel = document.createElement('div');
      stampLabel.className = 'invoice-stamp-label';
      stampLabel.textContent = '營業人蓋用統一發票專用章';
      const stampReminder = document.createElement('div');
      stampReminder.className = 'invoice-stamp-reminder';
      const reminder = document.createElement('strong');
      reminder.className = 'invoice-required-mark';
      reminder.textContent = '記得蓋發票章';
      stampReminder.append(reminder);
      stamp.append(stampLabel, stampReminder);
      tableRows.replaceChildren(...group.rows);
    }

    function drawPaper(rows, totals) {
      const format = invoiceTypes[type];
      const [year, month, day] = fields.date.value.split('-').map(Number);
      const validDate = fields.date.validity.valid;
      const isBusiness = type === 'three';
      paperFields.buyer.classList.toggle('invoice-required-mark', isBusiness);
      paperFields.heading.textContent = '統一發票（' + format.title + '）';
      periodMismatch.hidden = !validDate || (year === openingYear && periodStartIndex(month) === firstPeriodMonth);
      paperFields.buyer.textContent = fields.buyer.value.trim();
      paperFields.address.textContent = fields.address.value.trim();
      paperFields.year.textContent = validDate ? year - 1911 : '';
      paperFields.month.textContent = validDate ? month : '';
      paperFields.day.textContent = validDate ? day : '';
      const ubn = fields.ubn.value;
      const invalidUbn = isBusiness && (/\D/.test(ubn) || (ubn.length === 8 && !validUBN(ubn)));
      ubnError.hidden = !invalidUbn;
      ubnError.textContent = invalidUbn ? '統編格式或檢查碼不符，請核對 8 位數字。' : '';
      if (invalidUbn) fields.ubn.setAttribute('aria-invalid', 'true');
      else fields.ubn.removeAttribute('aria-invalid');
      ubnRow.hidden = !isBusiness;
      if (isBusiness) {
        paperFields.ubn.setAttribute('aria-label', ubn || '統一編號尚未填寫');
        paperFields.ubn.replaceChildren(...Array.from({ length: 8 }, (_, index) => {
          const box = document.createElement('span');
          box.textContent = ubn[index] ?? '';
          box.setAttribute('aria-hidden', 'true');
          return box;
        }));
      } else {
        paperFields.ubn.removeAttribute('aria-label');
        paperFields.ubn.replaceChildren();
      }
      const basis = fields.basis.value;
      const taxType = fields.tax.value;
      drawPaperRows(invoiceLines(rows, basis, format.basis, taxType), totals, format.basis, taxType);
      conversionNote.hidden = basis === format.basis || taxType !== 'standard' || !totals;
    }

    typeButtons.forEach(button => {
      button.addEventListener('click', () => {
        selectedType = button.dataset.invoiceType;
        const format = invoiceTypes[selectedType];
        for (const option of typeButtons) option.setAttribute('aria-pressed', String(option === button));
        requestMessage.value = format.request;
        requestMessage.rows = format.request.split('\n').length + 1;
        copyStatus.textContent = '';
        startButton.textContent = '開始填寫' + format.title + ' →';
        request.hidden = false;
      });
    });
    startButton.addEventListener('click', () => selectType(selectedType));
    root.querySelectorAll('[data-invoice-go]').forEach(button => {
      button.addEventListener('click', () => showStep(button.dataset.invoiceGo));
    });
    addButton.addEventListener('click', () => {
      const row = addItem();
      if (!row) return;
      updateItemControls();
      updatePreview();
      row.querySelector('input').focus();
    });
    items.addEventListener('click', event => {
      const button = event.target.closest('[data-remove-item]');
      if (!button || button.disabled) return;
      const row = button.closest('.invoice-item');
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      updateItemControls();
      updatePreview();
      next.querySelector('input').focus();
    });
    root.querySelector('[data-invoice-demo]').addEventListener('click', () => {
      const business = type === 'three';
      fields.buyer.value = business ? '示範設計工作室' : '';
      fields.ubn.value = business ? '00000000' : '';
      fields.address.value = '';
      fields.date.value = openedOn;
      fields.basis.value = invoiceTypes[type].basis;
      fields.tax.value = 'standard';
      items.replaceChildren();
      addItem({ name: '明信片', quantity: 2, price: business ? 100 : 105 });
      addItem({ name: '海報設計', quantity: 1, price: business ? 1000 : 1050 });
      updateItemControls();
      updatePreview();
    });
    form.addEventListener('input', updatePreview);
    form.addEventListener('submit', event => event.preventDefault());

    addItem();
    updateItemControls();
    return { open: () => showStep('choice', false), focus };
  }

  window.InvoiceElf = { connect };
})();
