#!/usr/bin/env python3
"""Audit free trial terhadap n8n LOKAL: mulai trial, status di panel, ledger, dan percobaan farming
(akun Google/email baru dengan akun TikTok yang sama, perangkat sama, jaringan sama).

  node dev/mailcatcher.mjs &      # sekali
  python3 dev/test_trial_api.py

Akun TikTok uji disisipkan langsung ke wany_tt_accounts (OAuth asli tidak bisa di localhost).
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parent.parent))
from test_auth import check, registered, results, rid  # noqa: E402
from test_tt_api import add_tt, mcp, CFG  # noqa: E402


def dev():
    return rid(32).encode().hex()[:32]


def ledger_for(gid):
    out = json.loads(mcp.call('get_data_table_rows', {'dataTableId': CFG['tables']['trials'], 'projectId': CFG['projectId'],
                                                       'filter': {'type': 'and', 'filters': [{'columnName': 'group_id', 'condition': 'eq', 'value': gid}]}}))
    return out['rows']


def uid(c):
    return c.api('auth.me')[1]['user']['uid']


def main():
    print('Trial dasar')
    a, _ = registered('Trial A')
    ua = uid(a)
    s, d = a.api('billing.get')
    t = d.get('billing', {}).get('trial', {})
    check('akun baru: tawaran trial tampil', s == 200 and t.get('offer') and t.get('days') == 14 and t.get('plan') == 'pro', d)
    dev_a = dev()
    s, d = a.api('trial.start', {'device': dev_a})
    check('tanpa akun sosial ditolak', s == 400 and d.get('code') == 'no_account', d)
    tt_a = '-000trial' + rid(10)
    add_tt(tt_a, ua)
    s, d = a.api('trial.start', {'device': dev_a})
    check('dengan akun TikTok -> trial aktif', s == 200 and d.get('ok') and d['trial']['plan'] == 'pro', d)
    s, d = a.api('auth.me')
    b = d.get('billing', {})
    check('panel: paket Pro trial, kuota dibatasi', b.get('plan', {}).get('id') == 'pro' and b.get('plan', {}).get('dm') == 1000
          and b.get('plan', {}).get('ai') == 100 and b.get('trial', {}).get('active') and not b['trial'].get('offer'), b)
    rows = ledger_for(ua)
    check('ledger tercatat dengan ID TikTok, email/perangkat/IP di-hash', len(rows) == 1 and (',tt:' + tt_a + ',') in rows[0]['social_ids']
          and len(rows[0]['email_key']) == 64 and len(rows[0]['device']) == 64 and len(rows[0]['ip_key']) == 64, rows)
    s, d = a.api('trial.start', {'device': dev_a})
    check('trial kedua di akun yang sama ditolak', s == 400 and d.get('code') == 'used', d)

    print('Akun yang ditautkan selama trial ikut dikunci')
    tt_a2 = '-000trial' + rid(10)
    add_tt(tt_a2, ua)
    a.api('auth.me')
    rows = ledger_for(ua)
    check('akun TikTok kedua masuk ledger setelah panel dibuka', rows and (',tt:' + tt_a2 + ',') in rows[0]['social_ids'], rows)

    print('Percobaan farming')
    f1, _ = registered('Farmer 1')
    add_tt(tt_a2, uid(f1))  # akun TikTok yang sama ditautkan ke akun Wanychat baru
    s, d = f1.api('trial.start', {'device': dev()})
    check('akun Wanychat baru + akun TikTok yang pernah trial -> ditolak', s == 400 and d.get('code') == 'social_used', d)
    f2, _ = registered('Farmer 2')
    add_tt('-000trial' + rid(10), uid(f2))
    s, d = f2.api('trial.start', {'device': dev_a})
    check('akun baru + TikTok baru tapi perangkat sama -> ditolak', s == 400 and d.get('code') == 'device_used', d)
    # Jaringan yang sama (batas 3 per 30 hari): A sudah 1, dua lagi lolos, yang keempat ditolak
    oks = []
    for i in range(3):
        c, _ = registered('Satu jaringan %d' % i)
        c.ip = a.ip
        add_tt('-000trial' + rid(10), uid(c))
        oks.append(c.api('trial.start', {'device': dev()}))
    check('jaringan sama: trial ke-2 dan ke-3 lolos', oks[0][0] == 200 and oks[1][0] == 200, oks[:2])
    check('jaringan sama: trial ke-4 dalam 30 hari ditolak', oks[2][0] == 400 and oks[2][1].get('code') == 'ip_limit', oks[2])

    print('\n%d/%d uji lolos' % (sum(1 for _, ok in results if ok), len(results)))
    sys.exit(0 if all(ok for _, ok in results) else 1)


if __name__ == '__main__':
    main()
