(() => {
  'use strict';

  function watermarkImage(image, text) {
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const font = '"PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", sans-serif';
    const angle = -Math.PI / 11;
    context.font = `700 100px ${font}`;
    const textWidth = .78 * Math.min(canvas.width / Math.cos(angle), canvas.height / Math.abs(Math.sin(angle)));
    const fontSize = Math.min(100 * textWidth / context.measureText(text).width, .18 * Math.min(canvas.width, canvas.height));
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(angle);
    context.font = `700 ${fontSize}px ${font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = fontSize * .06;
    context.strokeStyle = 'rgba(255, 255, 255, .78)';
    context.fillStyle = 'rgba(92, 27, 37, .64)';
    context.strokeText(text, 0, 0);
    context.fillText(text, 0, 0);

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('無法產生浮水印圖片')), 'image/png');
    });
  }

  function connect(slot, onChange = () => {}, { watermark } = {}) {
    const drop = slot.querySelector('.photo-drop');
    const action = drop.querySelector('span');
    const thumbnail = drop.querySelector('img');
    const picker = slot.querySelector('input[type="file"]');
    const remove = slot.querySelector('.photo-clear');
    const status = slot.querySelector('.photo-status');
    const emptyText = action.textContent;
    let currentUrl;
    let revision = 0;
    let pending = false;

    function display(url) {
      const previousUrl = currentUrl;
      currentUrl = url;
      if (url) thumbnail.src = url;
      else thumbnail.removeAttribute('src');
      thumbnail.hidden = remove.hidden = !url;
      action.textContent = url ? '更換圖片' : emptyText;
      onChange(url);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    }

    async function load(file) {
      if (!file) return;
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        status.textContent = '請使用 JPG、PNG 或 WebP 圖片。';
        return;
      }
      const attempt = ++revision;
      pending = true;
      status.textContent = '正在開啟圖片…';
      const sourceUrl = URL.createObjectURL(file);
      let attachmentUrl = sourceUrl;
      let failureMessage = '圖片無法開啟，請更換檔案。';
      const image = new Image();
      image.src = sourceUrl;
      try {
        await image.decode();
        if (watermark && attempt === revision) {
          status.textContent = '正在加上浮水印…';
          failureMessage = '無法加上浮水印，請重新選擇影本。';
          attachmentUrl = URL.createObjectURL(await watermarkImage(image, watermark));
        }
      } catch {
        URL.revokeObjectURL(sourceUrl);
        if (attempt === revision) {
          pending = false;
          status.textContent = failureMessage;
        }
        return;
      }

      if (attachmentUrl !== sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (attempt !== revision) {
        URL.revokeObjectURL(attachmentUrl);
        return;
      }
      pending = false;
      display(attachmentUrl);
      status.textContent = watermark ? '影本已附上並加上浮水印。' : '圖片已附上。';
    }

    drop.addEventListener('click', () => picker.click());
    picker.addEventListener('change', () => {
      load(picker.files[0]);
      picker.value = '';
    });
    drop.addEventListener('paste', event => {
      const item = [...(event.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
      if (!item) return;
      event.preventDefault();
      load(item.getAsFile());
    });
    drop.addEventListener('dragover', event => {
      event.preventDefault();
      drop.classList.add('is-dragging');
    });
    drop.addEventListener('dragleave', event => {
      if (!drop.contains(event.relatedTarget)) drop.classList.remove('is-dragging');
    });
    drop.addEventListener('drop', event => {
      event.preventDefault();
      drop.classList.remove('is-dragging');
      const files = event.dataTransfer?.files;
      if (files?.length > 1) status.textContent = '請一次上傳一張圖片。';
      else load(files?.[0]);
    });
    remove.addEventListener('click', () => {
      revision += 1;
      pending = false;
      display(undefined);
      status.textContent = '圖片已移除。';
      drop.focus();
    });

    return {
      get pending() { return pending; },
      get url() { return currentUrl; },
      focus: () => drop.focus()
    };
  }

  window.PhotoAttachments = { connect };
})();
