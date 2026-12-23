// Pesan ke pelanggan yang dikirim Admin API (kabar pesanan) -> item per baris untuk dicatat di Inbox
return ($input.first().json.chat || []).map(json => ({ json }));
