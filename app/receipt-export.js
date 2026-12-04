(() => {
  "use strict";

  const office = "http://schemas.openxmlformats.org";
  const wordNamespace = office + "/wordprocessingml/2006/main";
  const officeRelationships = office + "/officeDocument/2006/relationships";
  const packageRelationships = office + "/package/2006/relationships";
  const drawingNamespace = office + "/drawingml/2006";
  const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const pageContentWidth = 10546;
  const landscapeContentWidth = 15478;
  const platform = navigator.userAgentData?.platform || navigator.platform;
  const chineseFont = /mac|iphone|ipad/i.test(platform) ? "PingFang TC"
    : /win/i.test(platform) ? "Microsoft JhengHei" : "Noto Sans CJK TC";
  const receiptFont = /mac|iphone|ipad/i.test(platform) ? "Songti TC"
    : /win/i.test(platform) ? "PMingLiU" : "Noto Serif CJK TC";
  const encoder = new TextEncoder();

  function escapeXml(value) {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      .replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
      })[character]);
  }

  function textRun(value, bold = false, size = 21, serif = false) {
    if (!value) return "";
    const latinFont = serif ? "Times New Roman" : "Arial";
    return `<w:r><w:rPr><w:rFonts w:ascii="${latinFont}" w:hAnsi="${latinFont}" w:eastAsia="${serif ? receiptFont : chineseFont}"/>${bold ? "<w:b/>" : ""}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:eastAsia="zh-TW"/></w:rPr><w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r>`;
  }

  function paragraph(runs, { align = "left", after = 0, keepNext = false, before = 0, line = 0,
    lineRule = "atLeast", pageBreakBefore = false } = {}) {
    const spacing = line ? ` w:line="${line}" w:lineRule="${lineRule}"` : "";
    return `<w:p><w:pPr>${keepNext ? "<w:keepNext/>" : ""}${pageBreakBefore ? "<w:pageBreakBefore/>" : ""}<w:spacing w:before="${before}" w:after="${after}"${spacing}/><w:jc w:val="${align}"/></w:pPr>${runs}</w:p>`;
  }

  function cellRuns(cell, imageRuns, { serif = false, size = 21 } = {}) {
    const tokens = [];
    function visit(node) {
      if (node.nodeType === 3) {
        tokens.push(node.textContent);
        return;
      }
      if (node.nodeType !== 1 || node.hidden) return;
      switch (node.tagName) {
        case "IMG":
          if (imageRuns.has(node)) tokens.push({ image: imageRuns.get(node) });
          return;
        case "BR":
          tokens.push({ lineBreak: true });
          return;
        case "DIV":
          tokens.push({ lineBreak: true });
          break;
      }
      node.childNodes.forEach(visit);
    }
    cell.childNodes.forEach(visit);

    const runs = [];
    let pendingText = "";
    const bold = !serif && cell.tagName === "TH";
    const addText = () => {
      const spacing = serif ? /[ \t\r\n]+/g : /\s+/g;
      runs.push(textRun(pendingText.replace(spacing, " ").trim(), bold, size, serif));
      pendingText = "";
    };
    for (const token of tokens) {
      if (typeof token === "string") {
        pendingText += token;
        continue;
      }
      addText();
      if (token.image) runs.push(token.image);
      else if (runs.some(Boolean)) runs.push("<w:r><w:br/></w:r>");
    }
    addText();
    return runs.join("");
  }

  function receiptTableXml(table, imageRuns, contentWidth) {
    const scale = value => Math.round(contentWidth * value / 100);
    let boundary = 0;
    const widths = Array.from(table.querySelectorAll("col"), column => {
      const start = scale(boundary);
      boundary += Number.parseFloat(column.style.width);
      return scale(boundary) - start;
    });
    const grid = widths.map(width => `<w:gridCol w:w="${width}"/>`).join("");
    const rule = side => `<w:${side} w:val="single" w:sz="6" w:color="111111"/>`;
    const outerBorders = ["top", "left", "bottom", "right"].map(rule).join("");
    const verticalPadding = 45;
    const rows = Array.from(table.rows, row => {
      const height = scale(Number(row.style.getPropertyValue("--row-height"))) - 2 * verticalPadding;
      let column = 0;
      const cells = Array.from(row.cells, cell => {
        const span = cell.colSpan;
        const width = widths.slice(column, column + span).reduce((total, value) => total + value, 0);
        column += span;
        const spanXml = span > 1 ? `<w:gridSpan w:val="${span}"/>` : "";
        const align = cell.classList.contains("receipt-center") ? "center"
          : cell.classList.contains("receipt-right") ? "right" : "left";
        const inset = scale(Number(cell.style.getPropertyValue("--cell-inset") || 1));
        const bottom = row.classList.contains("receipt-rule") ? rule("bottom") : "";
        const right = cell.scope === "row" ? rule("right") : "";
        const borders = bottom || right ? `<w:tcBorders>${bottom}${right}</w:tcBorders>` : "";
        const margins = `<w:tcMar><w:top w:w="${verticalPadding}" w:type="dxa"/><w:left w:w="${inset}" w:type="dxa"/><w:bottom w:w="${verticalPadding}" w:type="dxa"/><w:right w:w="${scale(1)}" w:type="dxa"/></w:tcMar>`;
        const compact = cell.classList.contains("receipt-compact");
        const runs = cellRuns(cell, imageRuns, { serif: true, size: compact ? 30 : 32 });
        const contents = paragraph(runs, { align, line: compact ? 375 : 405, lineRule: "exact" });
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${spanXml}${borders}${margins}<w:vAlign w:val="center"/></w:tcPr>${contents}</w:tc>`;
      }).join("");
      return `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${height}" w:hRule="atLeast"/></w:trPr>${cells}</w:tr>`;
    }).join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="${contentWidth}" w:type="dxa"/><w:tblBorders>${outerBorders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`;
  }

  function tableXml(table, imageRuns, contentWidth) {
    const rows = Array.from(table.rows);
    if (rows.length === 0) return "";
    const columnCount = Math.max(...rows.map(row =>
      Array.from(row.cells).reduce((count, cell) => count + cell.colSpan, 0)
    ));
    const rowLabels = columnCount === 2 && rows.every(row => row.cells[0]?.scope === "row");
    const labelWidth = Math.round(contentWidth * 0.3);
    const widths = rowLabels ? [labelWidth, contentWidth - labelWidth] : Array.from({ length: columnCount }, (_, index) =>
      Math.round((index + 1) * contentWidth / columnCount) - Math.round(index * contentWidth / columnCount)
    );
    const grid = widths.map(width => `<w:gridCol w:w="${width}"/>`).join("");
    const borders = ["top", "left", "bottom", "right", "insideH", "insideV"]
      .map(side => `<w:${side} w:val="single" w:sz="6" w:color="69736E"/>`).join("");
    const margins = ["top", "left", "bottom", "right"]
      .map(side => `<w:${side} w:w="90" w:type="dxa"/>`).join("");
    const rowXml = rows.map((row, index) => {
      const attachmentHeader = index === 0 && table.hasAttribute("data-optional-attachment");
      let column = 0;
      const cells = Array.from(row.cells).map(cell => {
        const span = cell.colSpan;
        const width = widths.slice(column, column + span).reduce((total, value) => total + value, 0);
        column += span;
        const spanXml = span > 1 ? `<w:gridSpan w:val="${span}"/>` : "";
        const heading = cell.tagName === "TH";
        const background = heading ? '<w:shd w:fill="EEF2EF"/>' : "";
        const center = (heading && !rowLabels) || (table.classList.contains("receipt-attachments") && !cell.classList.contains("receipt-bank-data"));
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${spanXml}${background}<w:vAlign w:val="center"/></w:tcPr>${paragraph(cellRuns(cell, imageRuns), { align: center ? "center" : "left", keepNext: attachmentHeader })}</w:tc>`;
      }).join("");
      const minimumHeight = row.classList.contains("receipt-box") ? 1500
        : row.classList.contains("receipt-sign") ? 650 : 0;
      const heightXml = minimumHeight ? `<w:trHeight w:val="${minimumHeight}" w:hRule="atLeast"/>` : "";
      return `<w:tr><w:trPr><w:cantSplit/>${heightXml}${attachmentHeader ? "<w:tblHeader/>" : ""}</w:trPr>${cells}</w:tr>`;
    }).join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="${contentWidth}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>${margins}</w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rowXml}</w:tbl>`;
  }

  async function encodeImage(image, id) {
    if (image.decode) await image.decode();
    const scale = Math.min(1, 1200 / image.naturalWidth, 1200 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error("無法匯出證件影像")), "image/png");
    });
    const displayScale = Math.min(2000000 / canvas.width, 1250000 / canvas.height);
    const width = Math.round(canvas.width * displayScale);
    const height = Math.round(canvas.height * displayScale);
    const name = escapeXml(image.alt || "附件影像");
    const relationship = `image${id}`;
    return {
      path: `word/media/${relationship}.png`,
      relationship,
      bytes: new Uint8Array(await blob.arrayBuffer()),
      run: `<w:r><w:drawing><wp:inline><wp:extent cx="${width}" cy="${height}"/><wp:docPr id="${id}" name="${name}"/><a:graphic><a:graphicData uri="${drawingNamespace}/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationship}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    };
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? (value >>> 1) ^ 0xEDB88320 : value >>> 1;
    }
    return value;
  });

  function zip(entries) {
    const files = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const [name, value] of entries) {
      const path = encoder.encode(name);
      const bytes = typeof value === "string" ? encoder.encode(value) : value;
      let crc = 0xFFFFFFFF;
      for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
      crc ^= 0xFFFFFFFF;

      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034B50, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 0x0021, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, bytes.length, true);
      local.setUint32(22, bytes.length, true);
      local.setUint16(26, path.length, true);
      files.push(local.buffer, path, bytes);

      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014B50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(14, 0x0021, true);
      central.setUint32(16, crc, true);
      central.setUint32(20, bytes.length, true);
      central.setUint32(24, bytes.length, true);
      central.setUint16(28, path.length, true);
      central.setUint32(42, offset, true);
      directory.push(central.buffer, path);

      offset += local.byteLength + path.length + bytes.length;
      directorySize += central.byteLength + path.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054B50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end.buffer], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
  }

  async function downloadWord(article, { filename = "receipt.docx", landscape = false } = {}) {
    const imageNodes = Array.from(article.querySelectorAll("img:not([hidden])")).filter(image =>
      /^(blob:|data:image\/)/i.test(image.currentSrc || image.getAttribute("src") || "")
    );
    const images = await Promise.all(imageNodes.map((image, index) => encodeImage(image, index + 1)));
    const imageRuns = new Map(imageNodes.map((node, index) => [node, images[index].run]));
    const receiptLayout = article.querySelector("table[data-receipt-layout]");
    const receiptMargin = 850;
    const receiptContentWidth = 16838 - 2 * receiptMargin;
    const content = Array.from(article.children).filter(element => !element.hidden).map(element => {
      const title = element.tagName === "H3";
      if (receiptLayout) {
        if (element === receiptLayout) return receiptTableXml(element, imageRuns, receiptContentWidth);
        if (element.hasAttribute("data-receipt-attachments")) {
          const heading = textRun(element.querySelector("h4").textContent, true, 28, true);
          return paragraph(heading, { pageBreakBefore: true, keepNext: true, after: 180 })
            + tableXml(element.querySelector("table"), imageRuns, receiptContentWidth);
        }
        return paragraph(textRun(element.textContent.trim(), title, title ? 42 : 25, true), title
          ? { align: "center", line: 550, keepNext: true }
          : { before: 110, line: 340, lineRule: "exact" });
      }
      if (element.tagName === "TABLE") return tableXml(element, imageRuns, landscape ? landscapeContentWidth : pageContentWidth) + paragraph("", { after: 20 });
      return paragraph(textRun(element.textContent.trim(), title, title ? 36 : 21), {
        align: title ? "center" : "right",
        after: 120
      });
    }).join("");
    const size = landscape ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>';
    const margin = receiptLayout ? receiptMargin : 680;
    const topMargin = receiptLayout ? 680 : margin;
    const bottomMargin = receiptLayout ? 340 : margin;
    const section = `<w:sectPr>${size}<w:pgMar w:top="${topMargin}" w:right="${margin}" w:bottom="${bottomMargin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
    const documentXml = `<w:document xmlns:w="${wordNamespace}" xmlns:r="${officeRelationships}" xmlns:wp="${drawingNamespace}/wordprocessingDrawing" xmlns:a="${drawingNamespace}/main" xmlns:pic="${drawingNamespace}/picture"><w:body>${content}${section}</w:body></w:document>`;
    const contentTypes = `<Types xmlns="${office}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const mainRelationship = `<Relationships xmlns="${packageRelationships}"><Relationship Id="document" Type="${officeRelationships}/officeDocument" Target="word/document.xml"/></Relationships>`;
    const imageRelationships = images.map(image =>
      `<Relationship Id="${image.relationship}" Type="${officeRelationships}/image" Target="media/${image.relationship}.png"/>`
    ).join("");
    const entries = [
      ["[Content_Types].xml", xmlHeader + contentTypes],
      ["_rels/.rels", xmlHeader + mainRelationship],
      ["word/document.xml", xmlHeader + documentXml],
      ["word/_rels/document.xml.rels", xmlHeader + `<Relationships xmlns="${packageRelationships}">${imageRelationships}</Relationships>`],
      ...images.map(image => [image.path, image.bytes])
    ];
    const url = URL.createObjectURL(zip(entries));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  }

  function printPdf(article) {
    const cleanUp = () => {
      article.classList.remove("receipt-print-target");
      document.body.classList.remove("receipt-printing");
      window.removeEventListener("afterprint", cleanUp);
    };
    window.addEventListener("afterprint", cleanUp, { once: true });
    article.classList.add("receipt-print-target");
    document.body.classList.add("receipt-printing");
    try {
      window.print();
    } catch (error) {
      cleanUp();
      throw error;
    }
  }

  window.ReceiptExport = { printPdf, downloadWord };
})();
