import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ChevronRight, FileHeart, HeartPulse, MapPin, MessageSquareMore, Pill, QrCode, ShieldCheck, Stethoscope, Video } from 'lucide-react';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { createTéléconsultationRequest, saveHealthProfile } from '../domains/health/medOperations';
import { getAfriZiaNumber } from '../lib/profileIdentity';
import { cn } from '../lib/utils';

type MedTab = 'consultation' | 'dossier' | 'pharmacie';

const TABS: { id: MedTab; label: string }[] = [
  { id: 'consultation', label: 'Téléconsultation' },
  { id: 'dossier', label: 'Dossier' },
  { id: 'pharmacie', label: 'Pharmacie' }
];

const mapsSearch = (query: string) => `https://www.google.com/maps/search/${encodeURIComponent(query)}/`;

/** Écran AfriMed : téléconsultation, dossier santé et pharmacie, dans le design « santé connectée ». */
export default function AfriMedScreen() {
  const navigate = useNavigate();
  const { user, profile } = useFirebaseAuth();
  const [tab, setTab] = useState<MedTab>('consultation');
  const [need, setNeed] = useState('');
  const [city, setCity] = useState('');
  const [age, setAge] = useState('');
  const [allergies, setAllergies] = useState('');
  const [treatments, setTreatments] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!city && profile?.city) setCity(profile.city);
  }, [profile?.city]);

  const dossierId = user ? getAfriZiaNumber(user.uid).replace(/\s/g, '').slice(-4) : '----';

  const requireUser = () => {
    if (user) return true;
    navigate('/login', { state: { next: '/med' } });
    return false;
  };

  const sendConsultation = async (mode: 'video' | 'chat', event?: FormEvent) => {
    event?.preventDefault();
    if (!requireUser() || !user) return;
    setBusy(true);
    setStatus(null);
    try {
      const prefix = mode === 'video' ? 'Consultation vidéo souhaitée : ' : 'Consultation écrite : ';
      await createTéléconsultationRequest({
        user,
        need: need.trim() ? `${prefix}${need.trim()}` : '',
        city,
        urgency: 'Normal',
        language: 'Français'
      });
      setNeed('');
      setStatus({
        kind: 'ok',
        text: mode === 'video'
          ? 'Demande envoyée. Un praticien vous recontacte pour fixer la consultation vidéo.'
          : 'Demande envoyée. AfriZia vous oriente vers le bon praticien.'
      });
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : 'Demande AfriMed impossible.' });
    } finally {
      setBusy(false);
    }
  };

  const saveDossier = async () => {
    if (!requireUser() || !user) return;
    setBusy(true);
    setStatus(null);
    try {
      await saveHealthProfile({ user, age, allergies, treatments, notes });
      setStatus({ kind: 'ok', text: 'Dossier santé enregistré.' });
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : 'Dossier santé impossible.' });
    } finally {
      setBusy(false);
    }
  };

  const statusBox = status && (
    <p className={cn('afrimed-status mt-3 rounded-2xl px-4 py-3 text-[12px] font-bold leading-relaxed', status.kind === 'error' ? 'is-error' : 'is-ok')}>
      {status.text}
    </p>
  );

  return (
    <main className="afrimed min-h-full px-4 pb-10 pt-5">
      <header className="flex items-center justify-between">
        <button type="button" onClick={() => navigate(-1)} className="afrimed-square" aria-label="Retour">
          <ArrowDownLeft size={20} strokeWidth={2.2} />
        </button>
        <div className="text-center">
          <p className="afrimed-kicker text-[10px] font-black uppercase tracking-[0.24em]">Santé connectée</p>
          <h1 className="afrimed-title text-[22px] font-black leading-tight">AfriMed</h1>
        </div>
        <button type="button" onClick={() => navigate('/scan')} className="afrimed-square" aria-label="Scanner un QR code">
          <QrCode size={20} strokeWidth={2} />
        </button>
      </header>

      <section className="afrimed-hero relative mt-5 overflow-hidden rounded-[1.8rem] p-5">
        <svg className="afrimed-hero-heart pointer-events-none absolute -bottom-6 right-2 h-48 w-48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20.5s-7.5-4.4-7.5-10.1A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.8c0 5.7-7.5 10.1-7.5 10.1z" />
          <path d="M7.6 12.2h2.2l1.2-2.4 1.8 4.6 1.2-2.2h2.4" />
        </svg>
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="afrimed-hero-kicker text-[10px] font-black uppercase tracking-[0.24em]">Module AfriZia</p>
            <h2 className="afrimed-on-dark mt-2 text-[21px] font-black leading-[1.15]">Votre santé,<br />au même endroit.</h2>
          </div>
          <span className="afrimed-logo flex h-[3.9rem] w-[3.9rem] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[1.2rem]">
            <img src="/afrimed.jpeg" alt="AfriMed" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </span>
        </div>
        <div className="relative mt-8 flex items-end justify-between gap-2">
          <div>
            <p className="afrimed-on-dark-muted text-[11px] font-semibold">ID Dossier santé</p>
            <p className="afrimed-on-dark mt-1 whitespace-nowrap font-mono text-[15px] font-black tracking-[0.12em]">AFM •••• {dossierId}</p>
          </div>
          <span className="afrimed-secure inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-black">
            <ShieldCheck size={15} strokeWidth={2.2} /> Sécurisé
          </span>
        </div>
      </section>

      <nav className="afrimed-segment mt-4 grid grid-cols-3 gap-1 rounded-[1.3rem] p-1" aria-label="Services AfriMed">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => { setTab(item.id); setStatus(null); }}
            aria-pressed={tab === item.id}
            className={cn('afrimed-segment-item h-10 rounded-[1rem] text-[12.5px] font-black', tab === item.id && 'is-active')}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === 'consultation' && (
        <>
          <form onSubmit={(event) => sendConsultation('chat', event)} className="afrimed-card mt-4 rounded-[1.6rem] p-4">
            <h3 className="afrimed-title text-[17px] font-black">Parler à un médecin</h3>
            <p className="afrimed-muted mt-0.5 text-[12.5px] font-semibold">Décrivez votre besoin, AfriZia vous oriente.</p>
            <label className="afrimed-field mt-3 flex items-start gap-3 rounded-[1.2rem] px-4 py-3">
              <HeartPulse size={18} className="afrimed-green mt-0.5 shrink-0" />
              <textarea
                value={need}
                onChange={(event) => setNeed(event.target.value)}
                rows={2}
                placeholder="Symptômes, besoin ou question de santé..."
                className="min-h-[2.6rem] w-full resize-none bg-transparent text-[13px] font-semibold outline-none"
              />
            </label>
            <label className="afrimed-field mt-2 flex items-center gap-3 rounded-[1.2rem] px-4 py-2.5">
              <MapPin size={16} className="afrimed-green shrink-0" />
              <input value={city} onChange={(event) => setCity(event.target.value)} placeholder="Votre ville" className="w-full bg-transparent text-[13px] font-semibold outline-none" />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button type="button" disabled={busy} onClick={() => sendConsultation('video')} className="afrimed-btn-dark flex h-12 items-center justify-center gap-2 rounded-[1.1rem] text-[14px] font-black disabled:opacity-60">
                <Video size={18} /> Vidéo
              </button>
              <button type="submit" disabled={busy} className="afrimed-btn-green flex h-12 items-center justify-center gap-2 rounded-[1.1rem] text-[14px] font-black disabled:opacity-60">
                <MessageSquareMore size={18} /> {busy ? 'Envoi…' : 'Écrire'}
              </button>
            </div>
            {statusBox}
          </form>

          <a href={mapsSearch('centre de santé')} target="_blank" rel="noreferrer" className="afrimed-card mt-3 flex items-center gap-3 rounded-[1.4rem] p-3.5">
            <span className="afrimed-icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-[1rem]"><MapPin size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="afrimed-title block text-[14.5px] font-black">Centre de santé le plus proche</span>
              <span className="afrimed-muted block text-[12px] font-semibold">Ouvrir la carte autour de vous</span>
            </span>
            <ChevronRight size={18} className="afrimed-muted" />
          </a>
        </>
      )}

      {tab === 'dossier' && (
        <section className="afrimed-card mt-4 rounded-[1.6rem] p-4">
          <h3 className="afrimed-title flex items-center gap-2 text-[17px] font-black"><FileHeart size={18} className="afrimed-green" /> Mon dossier santé</h3>
          <p className="afrimed-muted mt-0.5 text-[12.5px] font-semibold">Ces informations aident le praticien. Elles restent dans votre dossier AfriMed.</p>
          <div className="mt-3 space-y-2">
            <input value={age} onChange={(event) => setAge(event.target.value)} inputMode="numeric" placeholder="Âge" className="afrimed-field h-12 w-full rounded-[1.1rem] px-4 text-[13px] font-semibold outline-none" />
            <input value={allergies} onChange={(event) => setAllergies(event.target.value)} placeholder="Allergies connues" className="afrimed-field h-12 w-full rounded-[1.1rem] px-4 text-[13px] font-semibold outline-none" />
            <input value={treatments} onChange={(event) => setTreatments(event.target.value)} placeholder="Traitements en cours" className="afrimed-field h-12 w-full rounded-[1.1rem] px-4 text-[13px] font-semibold outline-none" />
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="Notes utiles au praticien" className="afrimed-field w-full resize-none rounded-[1.1rem] px-4 py-3 text-[13px] font-semibold outline-none" />
            <button type="button" onClick={saveDossier} disabled={busy} className="afrimed-btn-green h-12 w-full rounded-[1.1rem] text-[14px] font-black disabled:opacity-60">
              {busy ? 'Enregistrement…' : 'Enregistrer mon dossier'}
            </button>
          </div>
          {statusBox}
        </section>
      )}

      {tab === 'pharmacie' && (
        <section className="mt-4 space-y-3">
          <a href={mapsSearch('pharmacie')} target="_blank" rel="noreferrer" className="afrimed-card flex items-center gap-3 rounded-[1.4rem] p-3.5">
            <span className="afrimed-icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-[1rem]"><Pill size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="afrimed-title block text-[14.5px] font-black">Pharmacies proches</span>
              <span className="afrimed-muted block text-[12px] font-semibold">Ouvrir la carte autour de vous</span>
            </span>
            <ChevronRight size={18} className="afrimed-muted" />
          </a>
          <Link to="/med/pharmacie" className="afrimed-card flex items-center gap-3 rounded-[1.4rem] p-3.5">
            <span className="afrimed-icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-[1rem]"><Stethoscope size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="afrimed-title block text-[14.5px] font-black">Pharmacie & soins</span>
              <span className="afrimed-muted block text-[12px] font-semibold">Produits et offres santé sur AfriZia</span>
            </span>
            <ChevronRight size={18} className="afrimed-muted" />
          </Link>
        </section>
      )}
    </main>
  );
}
