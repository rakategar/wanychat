import { useEffect, useRef, useState } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { Icon } from '../components/Icon'
import { getLessons, getTopics, type Lesson } from '../edukasi'
import { getLang, L } from '../i18n'
import './landing.css'
import './edukasi.css'

// Halaman edukasi publik (#/edukasi, #/edukasi?v=slug untuk satu video). Isinya diatur di src/edukasi.ts.
const clock = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')

// start = null: hanya poster. Video (dan iframe YouTube) baru dimuat setelah diklik, jadi halaman tetap ringan
// dan YouTube tidak dihubungi sebelum pengunjung memutar video.
function Player({ lesson, start, onPlay }: { lesson: Lesson; start: { at: number } | null; onPlay: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (!start || !v) return
    setFailed(false)
    v.currentTime = start.at
    // Ditolak browser (mis. mode hemat data): kontrol video tetap tampil, pengunjung menekan putar sendiri
    v.play().catch(() => {})
    v.focus({ preventScroll: true })
  }, [start])

  if (!start) {
    return (
      <button className="edu-poster" onClick={onPlay} aria-label={L('Putar video: ', 'Play video: ') + lesson.title}>
        <img src={lesson.poster} alt="" width={1280} height={720} />
        <span className="edu-play"><Icon name="play" size={30} /></span>
      </button>
    )
  }
  if (lesson.youtube) {
    return (
      <iframe key={start.at} title={lesson.title} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen
        src={`https://www.youtube-nocookie.com/embed/${lesson.youtube}?autoplay=1&rel=0&playsinline=1&start=${start.at}`} />
    )
  }
  return (
    <>
      <video ref={ref} src={lesson.file} poster={lesson.poster} controls playsInline preload="auto" aria-label={lesson.title} onError={() => setFailed(true)} />
      {failed && <p className="edu-fail" role="alert">{L('Videonya gagal dimuat. Cek koneksimu, lalu muat ulang halaman ini.', 'The video could not load. Check your connection, then reload this page.')}</p>}
    </>
  )
}

function Watch({ lesson }: { lesson: Lesson }) {
  const [start, setStart] = useState<{ at: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const jump = (at: number) => {
    setStart({ at })
    // Di HP daftar langkah ada di bawah video: bawa videonya kembali ke layar
    const r = box.current?.getBoundingClientRect()
    if (r && r.top < 80) window.scrollTo({ top: window.scrollY + r.top - 92, behavior: 'smooth' })
  }
  return (
    <article className="edu-watch">
      <div className="edu-player" ref={box}><Player lesson={lesson} start={start} onPlay={() => setStart({ at: 0 })} /></div>
      <h2>{lesson.title}</h2>
      <p className="edu-desc">{lesson.desc}{getLang() === 'en' && ' The video is in Indonesian.'}</p>
      {!!lesson.steps?.length && (
        <ol className="edu-steps" aria-label={L('Langkah di video ini', 'Steps in this video')}>
          {lesson.steps.map(([at, t]) => (
            <li key={at}><button onClick={() => jump(at)}><span className="t">{clock(at)}</span>{t}</button></li>
          ))}
        </ol>
      )}
    </article>
  )
}

export default function Edukasi({ signedIn, slug }: { signedIn: boolean; slug: string }) {
  const lessons = getLessons()
  const lesson = lessons.find((l) => l.slug === slug) || lessons[0]
  const topics = getTopics().filter((t) => lessons.some((l) => l.topic === t.id))
  const head = useRef<HTMLDivElement>(null)
  const first = useRef(true)

  useEffect(() => {
    const prev = document.title
    document.title = L('Edukasi · Wanychat', 'Learn · Wanychat')
    return () => { document.title = prev }
  }, [])
  // Buka halaman = dari atas. Ganti video dari daftar = ke video, bukan ke judul halaman.
  useEffect(() => {
    if (first.current) { first.current = false; window.scrollTo(0, 0); return }
    const r = head.current?.getBoundingClientRect()
    if (r && r.bottom < 80) window.scrollTo({ top: window.scrollY + r.bottom - 60, behavior: 'smooth' })
  }, [lesson.slug])

  return (
    <div className="landing">
      <SiteNav signedIn={signedIn} />
      <main className="edu lp-wrap" data-nav="cream">
        <div className="edu-head" ref={head}>
          <h1 className="display">{L('Belajar Wanychat', 'Learn Wanychat')}</h1>
          <p className="lp-sub">{L('Tonton caranya, lalu ikuti langkahnya di akunmu sendiri.', 'Watch how it works, then follow along in your own account.')}</p>
        </div>
        <div className="edu-grid">
          <Watch key={lesson.slug} lesson={lesson} />
          <nav className="edu-list" aria-label={L('Daftar video', 'Video list')}>
            {topics.map((t) => (
              <section key={t.id}>
                <h3>{t.label}</h3>
                {lessons.filter((l) => l.topic === t.id).map((l) => (
                  <a key={l.slug} href={'#/edukasi?v=' + l.slug} className={'edu-item' + (l.slug === lesson.slug ? ' on' : '')} aria-current={l.slug === lesson.slug ? 'true' : undefined}>
                    <span className="th"><img src={l.poster} alt="" width={1280} height={720} loading="lazy" /><small>{l.length}</small></span>
                    <b>{l.title}</b>
                  </a>
                ))}
              </section>
            ))}
            <p className="edu-help">{L('Masih bingung?', 'Still stuck?')} <a href="#/kontak">{L('Tanya kami', 'Ask us')}</a></p>
          </nav>
        </div>
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}
