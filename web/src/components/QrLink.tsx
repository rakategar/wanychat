import { useEffect, useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'

// QR code untuk link m.me: dibuat di browser (tanpa layanan luar), bisa diunduh sebagai PNG untuk dicetak.
function qrPng(text: string, cell = 12, margin = 4): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const size = (n + margin * 2) * cell
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#000'
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell)
  return canvas.toDataURL('image/png')
}

export function QrButton({ link, code }: { link: string; code: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn sm" onClick={() => setOpen(true)} disabled={!link}>QR</button>
      {open && <QrModal link={link} code={code} onClose={() => setOpen(false)} />}
    </>
  )
}

function QrModal({ link, code, onClose }: { link: string; code: string; onClose: () => void }) {
  const src = useMemo(() => qrPng(link), [link])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    setReady(!!src)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [src, onClose])
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="QR code link m.me" onClick={onClose}>
      <div className="card modal stack" style={{ alignItems: 'center', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
        <h3 className="card-title" style={{ margin: 0 }}>QR code link m.me</h3>
        {ready
          ? <img src={src} alt={`QR code untuk ${link}`} width={240} height={240} style={{ imageRendering: 'pixelated', borderRadius: 8 }} />
          : <p className="small muted">QR code gagal dibuat.</p>}
        <code className="small" style={{ wordBreak: 'break-all' }}>{link}</code>
        <p className="hint" style={{ margin: 0 }}>Pindai dengan kamera HP untuk langsung membuka Messenger Page ini. Cetak di kemasan, struk, atau poster.</p>
        <div className="row modal-actions" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={onClose}>Tutup</button>
          {ready && <a className="btn dark" href={src} download={`qr-mme-${code || 'link'}.png`}>Unduh PNG</a>}
        </div>
      </div>
    </div>
  )
}
