import { Icon, type IconName } from '../components/Icon'
import { Payments, Products } from './Catalog'
import OrdersPage from './Orders'
import { byLang, L } from '../i18n'

// Toko: satu menu untuk pesanan, katalog, dan cara bayar. Alamat tiap tab tetap #/orders, #/catalog, #/payments
// supaya tautan lama (email, petunjuk di halaman lain) tetap membuka tab yang benar.
export type ShopTab = 'orders' | 'catalog' | 'payments'
export const SHOP_TABS: { id: ShopTab; label: string; icon: IconName; about: string }[] = byLang(() => [
  { id: 'orders', label: L('Pesanan', 'Orders'), icon: 'bag', about: L('Dicatat AI dari DM Instagram, Messenger, dan WhatsApp. Cek bukti transfer (nominal harus sama dengan total, termasuk kode unik), lalu konfirmasi.', 'Taken by AI from Instagram DMs, Messenger, and WhatsApp. Check the transfer proof (the amount must match the total, including the unique code), then confirm.') },
  { id: 'catalog', label: L('Katalog', 'Catalog'), icon: 'box', about: L('Produk dan stok yang dipakai AI untuk menjawab pertanyaan pelanggan di Instagram, Facebook, TikTok, dan WhatsApp.', 'Products and stock the AI uses to answer customers on Instagram, Facebook, TikTok, and WhatsApp.') },
  { id: 'payments', label: L('Pembayaran', 'Payments'), icon: 'wallet', about: L('Rekening bank, e-wallet, dan QRIS yang dibagikan AI saat pelanggan bertanya cara bayar.', 'Bank accounts, e-wallets, and QRIS the AI shares when a customer asks how to pay.') },
])
export const isShop = (p: string): p is ShopTab => SHOP_TABS.some((t) => t.id === p)

export default function ShopPage({ tab, pending, onChanged }: { tab: ShopTab; pending: number; onChanged: () => void }) {
  return (
    <>
      <div className="page-head has-tabs">
        <div><h1>{L('Toko', 'Store')}</h1></div>
        <nav className="page-tabs" aria-label={L('Menu Toko', 'Store menu')}>
          {SHOP_TABS.map((t) => (
            <a key={t.id} href={'#/' + t.id} className={t.id === tab ? 'on' : ''} aria-current={t.id === tab ? 'page' : undefined}>
              <Icon name={t.icon} size={17} />{t.label}
              {t.id === 'orders' && pending > 0 && <span className="nav-count" aria-label={pending + L(' perlu dicek', ' to check')}>{pending > 99 ? '99+' : pending}</span>}
            </a>
          ))}
        </nav>
      </div>
      <p className="tab-about">{SHOP_TABS.find((t) => t.id === tab)!.about}</p>
      {tab === 'orders' ? <OrdersPage onChanged={onChanged} /> : tab === 'catalog' ? <Products /> : <Payments />}
    </>
  )
}
