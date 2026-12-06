import React from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store/useAppStore';
import { AfriZiaIcon } from './AfriZiaIcon';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { useAfriSpayWallet } from '../hooks/useAfriSpayWallet';
import { completeCommerceOrder } from '../domains/commerce';
import { downloadDataUrl, generateOrderDocumentPng, OrderDocumentKind } from '../lib/orderDocument';
import { notifyUser } from '../store/useNotificationCenter';

const formatPrice = (value: number, currency = 'USD') => {
  if (currency === 'USD') return `$${value.toLocaleString('fr-FR')}`;
  if (currency === 'CDF') return `${value.toLocaleString('fr-FR')} CDF`;
  return `${value.toLocaleString('fr-FR')} ${currency}`;
};

export default function BottomSheet() {
  const { isCheckoutOpen, selectedProduct, selectedDelivery, closeCheckout, removeFromCart } = useAppStore();
  const { user, profile, ensureAnonymousPurchaseSession } = useFirebaseAuth();
  const { balance, currency } = useAfriSpayWallet();
  const [paymentStatus, setPaymentStatus] = React.useState<'idle' | 'processing' | 'success' | 'pending'>('idle');
  const [paymentMode, setPaymentMode] = React.useState<'afrispay' | 'mobile_money' | 'delivery'>('afrispay');
  const [checkoutError, setCheckoutError] = React.useState('');
  const [documentStatus, setDocumentStatus] = React.useState('');
  const [deliveryAddress, setDeliveryAddress] = React.useState('');
  const [deliveryPhone, setDeliveryPhone] = React.useState('');
  const [mobileMoneyPhone, setMobileMoneyPhone] = React.useState('');
  const [confirmedOrder, setConfirmedOrder] = React.useState<{ orderId: string; threadId: string; villageStatus: string; documentType: OrderDocumentKind; totalAmount: number; currency: string; pendingPayment?: boolean } | null>(null);

  const deliveryPrice = Number(selectedDelivery?.price || 0);
  const totalAmount = Number(selectedProduct?.villagePrice || selectedProduct?.price || 0) + deliveryPrice;
  const isPhysicalProduct = selectedProduct?.productKind === 'physical';
  const isGuestCheckout = !user || user.isAnonymous;
  const checkoutKey = selectedProduct ? `${selectedProduct.id}:${selectedDelivery?.id || 'standard'}` : '';

  React.useEffect(() => {
    if (!isPhysicalProduct && paymentMode === 'delivery') setPaymentMode('afrispay');
  }, [isPhysicalProduct, paymentMode]);

  React.useEffect(() => {
    if (isCheckoutOpen && (!user || user.isAnonymous)) setPaymentMode('mobile_money');
  }, [isCheckoutOpen, user]);

  const handlePayment = async () => {
    if (!selectedProduct || paymentStatus === 'processing') return;
    setPaymentStatus('processing');
    setCheckoutError('');

    try {
      const checkoutUser = user || await ensureAnonymousPurchaseSession();
      if (checkoutUser.isAnonymous && paymentMode === 'afrispay') {
        throw new Error('Utilise Mobile Money ou crée un compte pour payer avec ZikPay.');
      }

      const result = await completeCommerceOrder({
        user: checkoutUser,
        profile,
        product: selectedProduct,
        delivery: selectedDelivery,
        paymentMode,
        checkoutKey,
        deliveryAddress,
        deliveryPhone,
        mobileMoneyPhone
      });
      removeFromCart(selectedProduct.id);
      setConfirmedOrder({
        orderId: result.orderId,
        threadId: result.threadId,
        villageStatus: result.villageStatus,
        documentType: result.documentType,
        totalAmount: result.totalAmount,
        currency: result.currency,
        pendingPayment: result.paymentStatus === 'pending_operator'
      });
      setPaymentStatus(result.paymentStatus === 'pending_operator' ? 'pending' : 'success');
      notifyUser(
        {
          title: result.paymentStatus === 'pending_operator' ? 'Commande enregistrée' : 'Commande confirmée',
          body: result.paymentStatus === 'pending_operator'
            ? `« ${selectedProduct.name} » : valide le paiement sur ton téléphone pour finaliser.`
            : `« ${selectedProduct.name} » · ${formatPrice(result.totalAmount, result.currency)}. Suis-la dans Mes commandes.`,
          kind: 'success',
          route: `/order/${result.orderId}`,
          module: 'Zando'
        },
        { system: true }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Paiement impossible.';
      setCheckoutError(paymentMode === 'mobile_money' && /wonya/i.test(message)
        ? 'Le paiement Mobile Money est indisponible pour le moment. Réessaie dans quelques instants.'
        : message);
      setPaymentStatus('idle');
    }
  };

  const handleClose = () => {
    if (paymentStatus !== 'processing') {
      setPaymentStatus('idle');
      setCheckoutError('');
      setDocumentStatus('');
      setConfirmedOrder(null);
      setPaymentMode('afrispay');
      setDeliveryAddress('');
      setDeliveryPhone('');
      setMobileMoneyPhone('');
      closeCheckout();
    }
  }

  const handleDownloadDocument = async () => {
    if (!confirmedOrder || !selectedProduct) return;

    setDocumentStatus('Préparation du document sécurisé...');
    try {
      const verificationUrl = `${window.location.origin}/order/${confirmedOrder.orderId}`;
      const dataUrl = await generateOrderDocumentPng({
        kind: confirmedOrder.documentType,
        orderId: confirmedOrder.orderId,
        product: selectedProduct,
        delivery: selectedDelivery,
        buyerName: profile?.displayName || user?.displayName || 'Client AfriZia',
        totalAmount: confirmedOrder.totalAmount,
        currency: confirmedOrder.currency,
        verificationUrl
      });
      downloadDataUrl(dataUrl, `afrisell-${confirmedOrder.documentType}-${confirmedOrder.orderId}.png`);
      setDocumentStatus('Document téléchargé.');
    } catch (error) {
      setDocumentStatus(error instanceof Error ? error.message : 'Téléchargement du document impossible.');
    }
  };

  return (
    <AnimatePresence>
      {isCheckoutOpen && selectedProduct && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="absolute inset-0 z-50 bg-[#000000]/80 backdrop-blur-md md:rounded-[3.5rem]"
          />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className="absolute bottom-0 inset-x-0 bg-[#000000] rounded-t-[2.5rem] z-50 max-h-[80%] flex flex-col items-center p-6 border-t border-[#1a1a1a]"
          >
            <div className="w-12 h-1 bg-gray-800 rounded-full mb-6 cursor-grab" />
            
            {paymentStatus === 'success' || paymentStatus === 'pending' ? (
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }} 
                animate={{ scale: 1, opacity: 1 }}
                className="flex w-full flex-col items-center justify-center py-8 text-center"
              >
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#15EA3E]/15">
                  <AfriZiaIcon name="check" size={32} className="text-[#15EA3E]" />
                </div>
                  <h3 className="mb-2 text-sm font-bold uppercase tracking-widest text-white">
                  {paymentStatus === 'pending'
                    ? 'Confirmation en attente'
                    : confirmedOrder?.documentType === 'invoice' ? 'Facture créée' : 'Commande confirmée'}
                  </h3>
                  <p className="text-xs font-semibold leading-relaxed text-gray-500">
                  {paymentStatus === 'pending'
                    ? 'Valide la demande sur ton téléphone. La commande, la livraison et l’accès digital seront confirmés automatiquement.'
                    : confirmedOrder?.documentType === 'invoice'
                    ? 'La facture de paiement à la livraison est prête avec QR de vérification.'
                    : 'Paiement confirmé, reçu, livraison Safari et chat vendeur/client sont créés.'}
                  </p>
                  {confirmedOrder && (
                    <div className="mt-4 grid w-full grid-cols-2 gap-2">
                    {paymentStatus === 'pending' ? (
                      <>
                        <Link to="/market/orders?view=purchases" onClick={handleClose} className="rounded-xl bg-[#15EA3E] px-2 py-3 text-center text-[9px] font-black uppercase tracking-wider text-black">
                          Suivre la commande
                        </Link>
                        <button type="button" onClick={handleClose} className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[9px] font-black uppercase tracking-wider text-white/70">
                          Fermer
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => void handleDownloadDocument()} className="rounded-xl bg-[#15EA3E] px-2 py-3 text-[9px] font-black uppercase tracking-wider text-black">
                          Télécharger {confirmedOrder.documentType === 'invoice' ? 'facture' : 'reçu'}
                        </button>
                        <Link to={`/order/${confirmedOrder.orderId}`} onClick={handleClose} className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">
                          Vérifier
                        </Link>
                        {selectedProduct.isDigital && <Link to={`/zandofy/access/${confirmedOrder.orderId}`} onClick={handleClose} className="rounded-xl border border-[#15EA3E]/25 bg-[#15EA3E]/10 px-2 py-3 text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">
                          Accès digital
                        </Link>}
                        <Link to="/chat" onClick={handleClose} className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">
                          Chat
                        </Link>
                        <Link to="/safari" onClick={handleClose} className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">
                          Livraison
                        </Link>
                        <button type="button" onClick={handleClose} className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[9px] font-black uppercase tracking-wider text-white/70">
                          Fermer
                        </button>
                      </>
                    )}
                    </div>
                  )}
                {documentStatus && (
                  <p className="mt-3 rounded-xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 px-3 py-2 text-[10px] font-bold text-[#15EA3E]">
                    {documentStatus}
                  </p>
                )}
                <p className="mt-3 text-[10px] font-mono text-gray-600">Order: {confirmedOrder?.orderId}</p>
              </motion.div>
            ) : (
              <div className="w-full flex-col flex gap-4">
                <div className="flex justify-between items-center w-full mb-2">
                  <h2 className="text-xs font-bold text-gray-400 uppercase tracking-[0.2em]">Checkout</h2>
                  <button onClick={handleClose} className="text-gray-500 hover:text-white transition-colors">
                    <AfriZiaIcon name="close" size={20} />
                  </button>
                </div>
                
                <div className="flex gap-4 items-center p-4 bg-[#0A0A0A] rounded-xl border border-gray-800">
                  <img loading="lazy" decoding="async" src={selectedProduct.imageUrl} alt={selectedProduct.name} className="w-16 h-16 rounded-lg object-cover" />
                  <div className="flex flex-col flex-1">
                     <span className="text-gray-500 text-[10px] font-bold uppercase tracking-wider">{selectedProduct.seller}</span>
                     <span className="text-[#e0e0e0] font-medium text-sm leading-tight mt-1">{selectedProduct.name}</span>
                     <div className="flex items-center justify-between mt-2">
                        <span className="text-[#15EA3E] font-mono font-bold">{formatPrice(selectedProduct.villagePrice, selectedProduct.currency)}</span>
                        <span className="text-gray-600 text-xs font-mono line-through">{formatPrice(selectedProduct.price, selectedProduct.currency)}</span>
                     </div>
                  </div>
                </div>

                <div className="flex justify-between p-4 bg-[#0A0A0A] rounded-xl mt-2 border border-gray-800">
                   <div className="flex flex-col">
                      <span className="text-gray-500 text-[10px] uppercase tracking-wider">Mon ZikPay</span>
                      <span className="text-[#FFFFFF] font-mono text-sm mt-1">{formatPrice(balance, currency)}</span>
                   </div>
                   <div className="flex items-center">
                      <span className="text-[#FFFFFF] text-[9px] font-bold uppercase bg-[#FFFFFF]/10 px-2 py-1 rounded">Connecté</span>
                   </div>
                </div>

                {selectedDelivery && (
                  <div className="rounded-xl border border-gray-800 bg-[#0A0A0A] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Livraison Safari</span>
                        <p className="mt-1 text-sm font-black text-white">{selectedDelivery.title}</p>
                      </div>
                      <span className="text-xs font-black text-[#15EA3E]">{selectedDelivery.price ? formatPrice(selectedDelivery.price, selectedProduct.currency) : 'Gratuit'}</span>
                    </div>
                  </div>
                )}

                {isPhysicalProduct && selectedDelivery?.id !== 'pickup' && (
                  <div className="space-y-2 rounded-xl border border-gray-800 bg-[#0A0A0A] p-4">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Coordonnées Safari</span>
                    <input value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} placeholder="Adresse complète de livraison" className="h-11 w-full rounded-xl border border-gray-800 bg-black/40 px-3 text-xs font-bold text-white outline-none focus:border-[#15EA3E]/50" />
                    <input value={deliveryPhone} onChange={(event) => setDeliveryPhone(event.target.value)} placeholder="Téléphone de réception" inputMode="tel" className="h-11 w-full rounded-xl border border-gray-800 bg-black/40 px-3 text-xs font-bold text-white outline-none focus:border-[#15EA3E]/50" />
                  </div>
                )}

                <div className={`grid gap-2 ${isPhysicalProduct ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {[
                    { id: 'afrispay', label: 'Mon ZikPay', body: 'Paiement instantané' },
                    { id: 'mobile_money', label: 'Mobile Money', body: 'Depuis ton numéro' },
                    ...(isPhysicalProduct ? [{ id: 'delivery', label: 'À la livraison', body: 'Facture sécurisée' }] : [])
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPaymentMode(mode.id as typeof paymentMode)}
                      disabled={mode.id === 'afrispay' && isGuestCheckout}
                      className={`rounded-xl border p-3 text-left disabled:cursor-not-allowed disabled:opacity-40 ${
                        paymentMode === mode.id
                          ? 'border-[#15EA3E]/45 bg-[#15EA3E]/10 text-white'
                          : 'border-gray-800 bg-[#0A0A0A] text-white/58'
                      }`}
                    >
                      <p className="text-[10px] font-black uppercase tracking-wider">{mode.label}</p>
                      <p className="mt-1 text-[9px] font-semibold text-white/40">{mode.id === 'afrispay' && isGuestCheckout ? 'Compte ZikPay requis' : mode.body}</p>
                    </button>
                  ))}
                </div>

                {isGuestCheckout && <p className="-mt-1 text-center text-[9px] font-semibold text-white/42">Paiement invité disponible avec Mobile Money. Tes achats restent accessibles sur cet appareil.</p>}

                {paymentMode === 'mobile_money' && totalAmount > 0 && (
                  <div className="space-y-2 rounded-xl border border-[#15EA3E]/25 bg-[#15EA3E]/[0.06] p-4">
                    <div className="flex items-center gap-2 text-[#15EA3E]">
                      <AfriZiaIcon name="phone" size={16} />
                      <span className="text-[10px] font-black uppercase tracking-wider">Paiement Mobile Money</span>
                    </div>
                    <input
                      value={mobileMoneyPhone}
                      onChange={(event) => setMobileMoneyPhone(event.target.value)}
                      placeholder="Numéro Mobile Money, ex. 0997654321"
                      inputMode="tel"
                      autoComplete="tel"
                      className="h-11 w-full rounded-xl border border-[#15EA3E]/20 bg-black/40 px-3 text-xs font-bold text-white outline-none placeholder:text-white/28 focus:border-[#15EA3E]/60"
                    />
                    <p className="text-[9px] font-semibold leading-relaxed text-white/45">Une demande de confirmation sera envoyée à ce numéro. Aucun détail technique n’est affiché.</p>
                  </div>
                )}

                {checkoutError && (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs font-semibold leading-relaxed text-red-100">
                    {checkoutError}
                  </div>
                )}

                <button 
                  onClick={handlePayment}
                  disabled={paymentStatus === 'processing'}
                  className="w-full mt-4 bg-[#15EA3E] text-black font-bold text-xs uppercase tracking-widest py-4 rounded-xl shadow-[0_0_15px_rgba(21,234,62,0.2)] hover:bg-[#1ee844] active:scale-95 transition-all disabled:bg-gray-800 disabled:text-gray-500"
                >
                   {paymentStatus === 'processing'
                     ? 'Confirmation...'
                     : paymentMode === 'delivery'
                       ? `Créer facture • ${formatPrice(totalAmount, selectedProduct.currency)}`
                       : paymentMode === 'mobile_money'
                         ? `Payer avec Mobile Money • ${formatPrice(totalAmount, selectedProduct.currency)}`
                         : totalAmount === 0 ? 'Confirmer gratuitement' : `Payer avec mon ZikPay • ${formatPrice(totalAmount, selectedProduct.currency)}`}
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
