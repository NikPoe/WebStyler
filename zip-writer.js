// Minimal ZIP writer. It stores entries without compression so the browser can
// export a complete folder without a library.
(() => {
  async function write(entries) {
    const enc = new TextEncoder();
    const records = [];
    const central = [];
    let offset = 0;
    let centralSize = 0;
    function header(size, signature) {
      const data = new Uint8Array(size);
      const view = new DataView(data.buffer);
      view.setUint32(0, signature, true);
      return { data, u16: (at, value) => view.setUint16(at, value, true), u32: (at, value) => view.setUint32(at, value, true) };
    }
    for (const entry of entries) {
      const name = enc.encode(entry.path);
      const bytes = typeof entry.text === 'string' ? enc.encode(entry.text) : new Uint8Array(await entry.blob.arrayBuffer());
      let sum = -1;
      for (const byte of bytes) {
        sum ^= byte;
        for (let bit = 0; bit < 8; bit++) sum = (sum >>> 1) ^ ((sum & 1) ? 0xedb88320 : 0);
      }
      sum ^= -1;
      const local = header(30, 0x04034b50);
      local.u16(4, 20); local.u16(6, 0x800); local.u16(12, 0x21);
      local.u32(14, sum); local.u32(18, bytes.length); local.u32(22, bytes.length); local.u16(26, name.length);
      records.push(local.data, name, bytes);
      const directory = header(46, 0x02014b50);
      directory.u16(4, 20); directory.u16(6, 20); directory.u16(8, 0x800); directory.u16(14, 0x21);
      directory.u32(16, sum); directory.u32(20, bytes.length); directory.u32(24, bytes.length); directory.u16(28, name.length); directory.u32(42, offset);
      central.push(directory.data, name);
      offset += local.data.length + name.length + bytes.length;
      centralSize += directory.data.length + name.length;
    }
    const end = header(22, 0x06054b50);
    end.u16(8, entries.length); end.u16(10, entries.length); end.u32(12, centralSize); end.u32(16, offset);
    return new Blob([...records, ...central, end.data], { type: 'application/zip' });
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  globalThis.WebStylerZip = { write, download };
})();
