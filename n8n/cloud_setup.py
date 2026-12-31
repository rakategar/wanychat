#!/usr/bin/env python3
"""Buat Data Table wany_* yang belum ada di n8n cloud; saat pertama kali juga salin data dari n8n lokal.

  python3 cloud_setup.py https://wanychat.remot.in

- ID tabel baru ditulis ke targets.json (bukan rahasia).
- Nilai rahasia (app_secret, token akun) disalin langsung antar-server dan TIDAK pernah dicetak.
- verify_token webhook Meta dibuat baru dan dicetak sekali (dibutuhkan untuk konfigurasi Meta).
"""
import json
import secrets
import sys
from pathlib import Path

from mcp import Client

ROOT = Path(__file__).parent
TARGETS = json.loads((ROOT / 'targets.json').read_text())
LOCAL, CLOUD = TARGETS['local'], TARGETS['cloud']

COLUMNS = {
    'settings': {'key': 'string', 'value': 'string'},
    'rules': {'account_id': 'string', 'name': 'string', 'active': 'boolean', 'channel': 'string',
              'post_ids': 'string', 'keywords': 'string', 'match_mode': 'string', 'comment_replies': 'string',
              'dm_message': 'string', 'dm_button_title': 'string', 'dm_content': 'string',
              'followup_enabled': 'boolean', 'followup_delay_min': 'number', 'followup_message': 'string',
              'ai_fallback': 'boolean', 'ai_context': 'string', 'hide_comment': 'boolean', 'ai_reply_all': 'boolean',
              'like_comment': 'boolean', 'dm_link_title': 'string', 'dm_link_url': 'string',
              'ai_orders': 'boolean'},
    # paused_until: automasi Messenger dijeda untuk kontak ini karena admin Page membalas manual
    'contacts': {'account_id': 'string', 'ig_user_id': 'string', 'username': 'string', 'last_user_msg_at': 'date',
                 'paused_until': 'date'},
    'events': {'account_id': 'string', 'type': 'string', 'status': 'string', 'rule_id': 'string',
               'rule_name': 'string', 'ig_user_id': 'string', 'username': 'string', 'ref_id': 'string',
               'media_id': 'string', 'text': 'string', 'error': 'string'},
    'followups': {'account_id': 'string', 'ig_user_id': 'string', 'username': 'string', 'rule_id': 'string',
                  'due_at': 'date', 'message': 'string', 'status': 'string', 'sent_at': 'date', 'error': 'string'},
    'accounts': {'ig_user_id': 'string', 'username': 'string', 'name': 'string', 'avatar': 'string',
                 'access_token': 'string', 'token_expires_at': 'date', 'token_refresh_error': 'string',
                 'ai_enabled': 'boolean', 'ai_persona': 'string', 'connected_at': 'date', 'owner_id': 'string'},
    # sesi panel: user_id = akun Wanychat (email/Google); ig_user_id / tt_open_id = akun sosial yang sedang dibuka
    'sessions': {'token': 'string', 'ig_user_id': 'string', 'expires_at': 'date', 'user_id': 'string',
                 'tt_open_id': 'string', 'fb_page_id': 'string', 'wa_phone_id': 'string'},
    # akun Wanychat: identitas login, terpisah dari akun sosial. group_id = kunci billing/kuota/kredit
    'users': {'uid': 'string', 'email': 'string', 'email_verified': 'boolean', 'password_hash': 'string',
              'google_sub': 'string', 'name': 'string', 'avatar': 'string', 'group_id': 'string',
              'onboarding': 'string', 'marketing_opt_in': 'boolean', 'last_login_at': 'date'},
    # kode OTP email (hanya hash): verifikasi email & reset password
    'otp': {'email': 'string', 'purpose': 'string', 'code_hash': 'string', 'expires_at': 'date', 'tries': 'number',
            'used': 'boolean', 'ip': 'string'},
    # akun TikTok (Accounts API); owner_id = group_id pemilik
    'tt_accounts': {'open_id': 'string', 'username': 'string', 'display_name': 'string', 'avatar': 'string',
                    'access_token': 'string', 'token_expires_at': 'date', 'refresh_token': 'string',
                    'refresh_expires_at': 'date', 'token_refresh_error': 'string', 'owner_id': 'string',
                    'connected_at': 'date', 'scope': 'string'},
    # Page Facebook (Messenger); owner_id = group_id pemilik. Page token dari long-lived user token tidak kedaluwarsa,
    # token_error terisi bila izin dicabut / token tidak valid (cek harian Scheduler)
    'fb_pages': {'page_id': 'string', 'name': 'string', 'avatar': 'string', 'category': 'string', 'access_token': 'string',
                 'token_error': 'string', 'owner_id': 'string', 'connected_at': 'date', 'ai_enabled': 'boolean',
                 'ai_persona': 'string', 'scope': 'string', 'messenger': 'string'},
    # posting multi-platform: isi posting, target per akun tujuan (antrean worker), media di bucket R2
    'posts': {'post_id': 'string', 'owner_id': 'string', 'user_id': 'string', 'kind': 'string', 'caption': 'string', 'media': 'string',
              'options': 'string', 'scheduled_at': 'date', 'client_ref': 'string'},
    'post_targets': {'post_id': 'string', 'owner_id': 'string', 'platform': 'string', 'account_id': 'string', 'username': 'string',
                     'kind': 'string', 'caption': 'string', 'media': 'string', 'options': 'string', 'status': 'string',
                     'container_id': 'string', 'children': 'string', 'publish_id': 'string', 'media_id': 'string',
                     'permalink': 'string', 'error': 'string', 'error_stage': 'string', 'retryable': 'boolean', 'tries': 'number',
                     'scheduled_at': 'date', 'next_at': 'date', 'started_at': 'date', 'done_at': 'date', 'note': 'string'},
    'media': {'media_id': 'string', 'owner_id': 'string', 'kind': 'string', 'mime': 'string', 'obj_key': 'string', 'size': 'number',
              'width': 'number', 'height': 'number', 'duration': 'number', 'fps': 'number', 'video_codec': 'string',
              'audio_codec': 'string', 'status': 'string', 'verified': 'boolean', 'post_id': 'string', 'expires_at': 'date',
              'note': 'string'},
    # langganan & superadmin
    'billing': {'account_id': 'string', 'plan': 'string', 'status': 'string', 'period_end': 'date',
                'subscription_id': 'string', 'subscription_name': 'string', 'cancel_at_period_end': 'boolean',
                'suspended': 'boolean', 'source': 'string', 'card_hint': 'string', 'last_order_id': 'string',
                'note': 'string'},
    'payments': {'order_id': 'string', 'account_id': 'string', 'plan': 'string', 'amount': 'number', 'status': 'string',
                 'payment_type': 'string', 'kind': 'string', 'transaction_id': 'string', 'paid_at': 'date',
                 'fee': 'number', 'note': 'string', 'credits': 'number', 'gateway': 'string',
                 'pay_url': 'string'},
    'usage': {'account_id': 'string', 'month': 'string', 'dm': 'number', 'ai': 'number', 'ai_tokens': 'number',
              'comments': 'number'},
    'admin_sessions': {'token_hash': 'string', 'expires_at': 'date', 'ip': 'string', 'ua': 'string'},
    'audit': {'actor': 'string', 'action': 'string', 'target': 'string', 'detail': 'string', 'ip': 'string'},
    # kredit balasan AI per grup langganan: granted ditulis Billing/superadmin, used ditulis Engine
    'credits': {'account_id': 'string', 'granted': 'number', 'used': 'number'},
    # ledger free trial (anti-farming), satu baris per trial; email/perangkat/IP disimpan sebagai hash
    'trials': {'group_id': 'string', 'user_id': 'string', 'email_key': 'string', 'device': 'string', 'ip_key': 'string',
               'social_ids': 'string', 'plan': 'string', 'started_at': 'date', 'ends_at': 'date', 'status': 'string'},
    # nomor WhatsApp Business (Cloud API resmi); owner_id = group_id pemilik. access_token = System User token permanen
    'wa_accounts': {'phone_number_id': 'string', 'waba_id': 'string', 'display_phone': 'string', 'verified_name': 'string',
                    'access_token': 'string', 'token_error': 'string', 'owner_id': 'string', 'connected_at': 'date',
                    'ai_enabled': 'boolean', 'ai_persona': 'string', 'quality': 'string',
                    'app_id': 'string', 'app_secret': 'string', 'pin': 'string'},
    # katalog jualan per grup langganan: dipakai AI semua kanal untuk menjawab stok/harga. image = media_id, image_key = kunci objek R2
    'products': {'owner_id': 'string', 'sku': 'string', 'name': 'string', 'aliases': 'string', 'description': 'string',
                 'price': 'number', 'stock': 'number', 'unit': 'string', 'image': 'string', 'image_key': 'string',
                 'active': 'boolean', 'low_stock': 'number'},
    # metode pembayaran milik penjual: bank, e-wallet, atau gambar QRIS (image = media_id, image_key = kunci objek R2)
    'pay_methods': {'owner_id': 'string', 'kind': 'string', 'label': 'string', 'account_no': 'string',
                    'account_name': 'string', 'image': 'string', 'image_key': 'string', 'note': 'string', 'active': 'boolean'},
    # pesanan dari chat (DM IG / Messenger / WhatsApp); stok baru berkurang saat penjual konfirmasi lunas
    'orders': {'order_id': 'string', 'owner_id': 'string', 'channel': 'string', 'account_id': 'string', 'contact_id': 'string',
               'contact_name': 'string', 'items': 'string', 'subtotal': 'number', 'unique_code': 'number', 'total': 'number',
               'status': 'string', 'proof_key': 'string', 'proof_hash': 'string', 'proof_at': 'date', 'note': 'string',
               'expires_at': 'date', 'paid_at': 'date', 'created_at': 'date', 'proof_prev': 'string'},
    # Inbox: percakapan (kontak x akun) + isi pesan Instagram & Messenger. media = JSON daftar lampiran (kunci objek bucket privat)
    'conversations': {'conv_id': 'string', 'owner_id': 'string', 'channel': 'string', 'account_id': 'string', 'contact_id': 'string',
                      'username': 'string', 'name': 'string', 'avatar': 'string', 'last_text': 'string', 'last_type': 'string',
                      'last_dir': 'string', 'last_source': 'string', 'last_mid': 'string', 'last_at': 'date', 'last_in_at': 'date',
                      'read_at': 'date', 'done_at': 'date', 'labels': 'string', 'starred': 'boolean', 'remind_at': 'date'},
    'messages': {'conv_id': 'string', 'owner_id': 'string', 'channel': 'string', 'account_id': 'string', 'contact_id': 'string',
                 'mid': 'string', 'dir': 'string', 'source': 'string', 'type': 'string', 'text': 'string', 'media': 'string',
                 'has_media': 'boolean', 'status': 'string', 'error': 'string', 'sent_at': 'date', 'client_ref': 'string',
                 'rule_name': 'string'},
    # Inbox: label (name + color) dan balasan cepat (name + body) buatan admin
    'inbox_kit': {'owner_id': 'string', 'kind': 'string', 'uid': 'string', 'name': 'string', 'color': 'string', 'body': 'string'},
    # Inbox: balasan terjadwal. status pending | sending | sent | failed | cancelled; ref = client_ref pesan yang akan dikirim
    'outbox': {'ref': 'string', 'owner_id': 'string', 'conv_id': 'string', 'channel': 'string', 'account_id': 'string', 'contact_id': 'string',
               'text': 'string', 'media': 'string', 'send_at': 'date', 'status': 'string', 'error': 'string'},
    # early access (mode beta): satu baris per akun Wanychat (uid). status pending | approved | rejected + isi form pendaftaran
    'beta': {'uid': 'string', 'email': 'string', 'name': 'string', 'status': 'string', 'platform': 'string', 'social': 'string',
             'business': 'string', 'plan': 'string', 'note': 'string', 'applied_at': 'date', 'decided_at': 'date'},
    # antrean event webhook Instagram: diputar ulang Scheduler jika eksekusi Engine terputus
    'inbox': {'key': 'string', 'raw': 'string', 'signature': 'string', 'status': 'string', 'tries': 'number',
              'error': 'string'},
}
# Kunci settings yang masih dipakai kode; sisanya warisan versi Telegram
KEEP_SETTINGS = ['graph_version', 'gemini_enabled', 'gemini_persona', 'app_secret', 'ig_app_id']


def rows(client, project, table_id):
    out = json.loads(client.call('get_data_table_rows', {'dataTableId': table_id, 'projectId': project}))
    return out['rows']


def strip(row, cols):
    return {k: row[k] for k in cols if k in row and row[k] is not None}


def main():
    public_url = sys.argv[1].rstrip('/')
    local, cloud = Client('local'), Client(CLOUD['mcp'])
    pid = CLOUD['projectId']

    existing = {t['name']: t['id'] for t in json.loads(cloud.call('search_data_tables', {})).get('data', [])}
    for key, cols in COLUMNS.items():
        name = 'wany_' + key
        if name not in existing:
            res = json.loads(cloud.call('create_data_table', {
                'projectId': pid, 'name': name, 'columns': [{'name': c, 'type': t} for c, t in cols.items()]}))
            existing[name] = res.get('id') or res['dataTable']['id']
            print('dibuat  ', name, existing[name])
        else:
            print('sudah ada', name, existing[name])
        CLOUD['tables'][key] = existing[name]
    (ROOT / 'targets.json').write_text(json.dumps(TARGETS, indent=2) + '\n')

    def copy(key, data):
        if not data:
            return
        for i in range(0, len(data), 50):
            cloud.call('add_data_table_rows', {'dataTableId': CLOUD['tables'][key], 'projectId': pid,
                                               'rows': data[i:i + 50]})
        print('disalin ', key, len(data), 'baris')

    if rows(cloud, pid, CLOUD['tables']['settings']):
        print('settings cloud sudah terisi, lewati salin data')
        return

    src = {}
    for r in rows(local, LOCAL['projectId'], LOCAL['tables']['settings']):
        if r.get('key') in KEEP_SETTINGS and r.get('value'):
            src[r['key']] = r['value']  # baris terakhir menang
    verify = secrets.token_urlsafe(18)
    settings = [{'key': k, 'value': v} for k, v in src.items()]
    settings += [{'key': 'verify_token', 'value': verify}, {'key': 'public_url', 'value': public_url}]
    copy('settings', settings)
    for key in ('rules', 'accounts', 'contacts'):
        copy(key, [strip(r, COLUMNS[key]) for r in rows(local, LOCAL['projectId'], LOCAL['tables'][key])])

    print('\nverify_token webhook Meta:', verify)
    print('settings yang disalin:', ', '.join(src))


if __name__ == '__main__':
    main()
