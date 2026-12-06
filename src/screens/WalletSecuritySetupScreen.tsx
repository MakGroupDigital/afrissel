import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ref, serverTimestamp, update } from 'firebase/database';
import { realtimeDb } from '../lib/firebase';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { cn } from '../lib/utils';

// Mêmes clés et même empreinte de PIN que le portefeuille ZikPay (WalletDashboard / accueil).
const settingsKey = (uid?: string) => `afrissel:settings:${uid || 'guest'}`;
const credentialKey = (uid?: string) => `afrissel:wallet-biometric:${uid || 'guest'}`;
const PIN_LENGTH = 6;

const hashPin = async (pin: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

const arrayBufferToBase64Url = (buffer: ArrayBuffer) => {
  const binary = String.fromCharCode(...Array.from(new Uint8Array(buffer)));
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

type Step = 1 | 2 | 3;

const STEPS: Array<{ id: Step; label: string }> = [
  { id: 1, label: 'Créer' },
  { id: 2, label: 'Confirmer' },
  { id: 3, label: 'Activé' }
];

export default function WalletSecuritySetupScreen() {
  const navigate = useNavigate();
  const { user, profile } = useFirebaseAuth();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [step, setStep] = React.useState<Step>(1);
  const [firstPin, setFirstPin] = React.useState('');
  const [pin, setPin] = React.useState('');
  const [useBiometric, setUseBiometric] = React.useState(() => typeof window !== 'undefined' && Boolean(window.PublicKeyCredential));
  const [status, setStatus] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const focusInput = () => inputRef.current?.focus();

  const saveSecurity = async (pinValue: string) => {
    if (!user) return;
    setBusy(true);
    try {
      const pinHash = await hashPin(pinValue);
      let biometricCredentialId: string | undefined;
      let biometricNote = '';

      if (useBiometric) {
        try {
          if (!window.PublicKeyCredential || !navigator.credentials?.create) throw new Error('indisponible');
          const credential = await navigator.credentials.create({
            publicKey: {
              challenge: crypto.getRandomValues(new Uint8Array(32)),
              rp: { name: 'AfriZia' },
              user: {
                id: new TextEncoder().encode(user.uid),
                name: user.email || user.uid,
                displayName: profile?.displayName || user.displayName || 'AfriZia'
              },
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
              authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
              timeout: 60000,
              attestation: 'none'
            }
          }) as PublicKeyCredential | null;
          if (!credential?.rawId) throw new Error('annulée');
          biometricCredentialId = arrayBufferToBase64Url(credential.rawId);
          window.localStorage.setItem(credentialKey(user.uid), biometricCredentialId);
        } catch {
          biometricNote = ' Empreinte non activée sur cet appareil : le PIN reste actif.';
        }
      }

      const securityPatch: Record<string, unknown> = { pinEnabled: true, pinHash };
      if (biometricCredentialId) {
        securityPatch.biometricEnabled = true;
        securityPatch.biometricCredentialId = biometricCredentialId;
      }

      // Copie locale (lue par l'accueil et le portefeuille) sans écraser les autres réglages.
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(window.localStorage.getItem(settingsKey(user.uid)) || '{}') as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      window.localStorage.setItem(settingsKey(user.uid), JSON.stringify({
        ...parsed,
        account: { ...((parsed.account as Record<string, unknown> | undefined) || {}), ...securityPatch }
      }));

      const remotePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      Object.entries(securityPatch).forEach(([key, value]) => {
        remotePatch[`account/${key}`] = value;
      });
      await update(ref(realtimeDb, `userSettings/${user.uid}`), remotePatch);

      setStep(3);
      setStatus(`PIN ZikPay activé.${biometricNote}`);
    } catch {
      setStatus('Enregistrement impossible. Vérifie ta connexion et réessaie.');
    } finally {
      setBusy(false);
    }
  };

  const handlePinChange = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, PIN_LENGTH);
    setPin(digits);
    setStatus('');
    if (digits.length < PIN_LENGTH || busy) return;

    if (step === 1) {
      setFirstPin(digits);
      setPin('');
      setStep(2);
      return;
    }
    if (step === 2) {
      if (digits !== firstPin) {
        setPin('');
        setStatus('Les deux PIN ne correspondent pas. Réessaie.');
        return;
      }
      void saveSecurity(digits);
    }
  };

  const goBack = () => {
    if (step === 2) {
      setStep(1);
      setFirstPin('');
      setPin('');
      setStatus('');
      return;
    }
    navigate(-1);
  };

  const isError = status.includes('correspondent') || status.includes('impossible');

  return (
    <main className="wsec-screen relative flex h-full min-h-0 flex-col overflow-y-auto px-4 pb-32 pt-4 scrollbar-hide">
      <header className="flex items-center gap-3">
        <button type="button" onClick={goBack} className="wsec-square-btn" aria-label="Retour">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <h1 className="wsec-title flex-1 pr-12 text-center">Sécuriser mon solde</h1>
      </header>

      <ol className="mt-5 flex items-start px-2" aria-label="Étapes">
        {STEPS.map((item, index) => (
          <React.Fragment key={item.id}>
            <li className={cn('wsec-step', step === item.id && 'is-current', step > item.id && 'is-done')}>
              <span className="wsec-step-dot">{step > item.id ? '✓' : item.id}</span>
              <span className="wsec-step-label">{item.label}</span>
            </li>
            {index < STEPS.length - 1 && (
              <span className="wsec-step-line" aria-hidden="true">
                <span style={{ width: step > item.id ? '100%' : step === item.id ? `${Math.max(12, (pin.length / PIN_LENGTH) * 100)}%` : '0%' }} />
              </span>
            )}
          </React.Fragment>
        ))}
      </ol>

      <section className="wsec-card mt-5" aria-hidden="true">
        <div className={cn('wsec-card-blur', step === 3 && 'is-clear')}>
          <div className="flex items-center gap-2">
            <span className="wsec-card-logo">a$</span>
            <span className="wsec-card-name">afrisPay</span>
            <span className="ml-auto wsec-card-chip" />
          </div>
          <p className="wsec-card-number mt-auto">•••• •••• ••••</p>
          <div className="mt-2 flex items-end justify-between">
            <span className="wsec-card-balance">••••••</span>
            <span className="wsec-card-spay">SPAY.</span>
          </div>
        </div>
        <div className="wsec-card-lock">
          <span className={cn('wsec-lock-ring', step === 3 && 'is-done')}>
            {step === 3 ? (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            ) : (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /><path d="M12 14.5v2.2" /></svg>
            )}
          </span>
          <span className="wsec-lock-label">{step === 3 ? 'Solde sécurisé' : 'Solde protégé'}</span>
        </div>
      </section>

      {step < 3 ? (
        <>
          <h2 className="wsec-heading mt-5">{step === 1 ? `Choisissez un PIN à ${PIN_LENGTH} chiffres` : 'Confirmez votre PIN'}</h2>
          <p className="wsec-sub mt-1">{step === 1 ? 'Il sera demandé avant chaque affichage du solde.' : 'Saisissez à nouveau les 6 chiffres.'}</p>

          <div className="relative mt-4" onClick={focusInput}>
            <input
              ref={inputRef}
              autoFocus
              value={pin}
              onChange={(event) => handlePinChange(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={PIN_LENGTH}
              disabled={busy}
              className="wsec-pin-input absolute inset-0 h-full w-full"
              aria-label={step === 1 ? 'Nouveau PIN ZikPay' : 'Confirmer le PIN ZikPay'}
            />
            <div className="grid grid-cols-6 gap-2 px-2" aria-hidden="true">
              {Array.from({ length: PIN_LENGTH }).map((_, index) => (
                <span
                  key={index}
                  className={cn('wsec-pin-box', index < pin.length && 'is-filled', index === pin.length && !busy && 'is-active')}
                >
                  {index < pin.length && <span className="wsec-pin-dot" />}
                </span>
              ))}
            </div>
          </div>

          <label className="wsec-toggle-row mt-4 flex items-center gap-3">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="wsec-finger shrink-0" aria-hidden="true">
              <path d="M12 11v3.5c0 2-.6 3.9-1.7 5.5" />
              <path d="M8.6 9.5A3.5 3.5 0 0 1 15.5 11v2c0 2.8-.7 5.4-2 7.6" />
              <path d="M5.8 15.5c.2-1.1.2-2.6.2-4.5a6 6 0 0 1 9.2-5.1" />
              <path d="M18.4 8.5c.4.8.6 1.6.6 2.5v1.5c0 1.6-.2 3.2-.6 4.7" />
            </svg>
            <span className="min-w-0 flex-1">
              <span className="wsec-toggle-title block">Déverrouiller avec l’empreinte</span>
              <span className="wsec-sub block">En plus du PIN</span>
            </span>
            <input type="checkbox" checked={useBiometric} onChange={(event) => setUseBiometric(event.target.checked)} className="peer sr-only" />
            <span className={cn('wsec-switch', useBiometric && 'is-on')} aria-hidden="true"><span /></span>
          </label>
        </>
      ) : (
        <>
          <h2 className="wsec-heading mt-5">Votre solde est protégé</h2>
          <p className="wsec-sub mt-1">Le PIN sera demandé avant chaque affichage du solde.</p>
          <button type="button" onClick={() => navigate('/wallet')} className="wsec-primary mt-5">Retour au portefeuille</button>
        </>
      )}

      {busy && <p className="wsec-sub mt-4 text-center">Activation en cours...</p>}
      {status && <p className={cn('wsec-status mt-4', isError && 'is-error')}>{status}</p>}
    </main>
  );
}
