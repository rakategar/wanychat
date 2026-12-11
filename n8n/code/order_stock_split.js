// Konfirmasi lunas: satu item per produk yang stoknya dikurangi (dihitung api_route.js). Tanpa produk -> item kosong (tidak cocok baris apa pun)
const s = $('Proses Permintaan').first().json.stock || [];
return (s.length ? s : [{ id: -1, owner_id: 'none', stock: 0 }]).map(x => ({ json: x }));
