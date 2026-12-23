// Echo yang mid-nya sudah tercatat di wany_messages = kiriman Wanychat sendiri: dibuang. Sisanya diteruskan ke chat_echo.js
const known = new Set($input.all().map(i => i.json).filter(r => r && r.id).map(r => r.owner_id + '|' + r.mid));
return $('Tunggu Echo').all().filter(i => !known.has(i.json.owner_id + '|' + i.json.mid)).map(i => ({ json: i.json }));
