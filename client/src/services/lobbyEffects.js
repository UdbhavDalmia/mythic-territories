// SECTION: IMPORTS
import { loadGsap } from './gsap.js';
import { getMotionPreference } from './motionPreference.js';

// SECTION: MOTION & DOM HELPERS
export const prefersReducedMotion = () =>
  getMotionPreference() === 'reduced' ||
  (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export const getDomElements = list => (list || []).filter(el => Boolean(el && el.nodeType === 1));

export const safeKillTweens = (gsap, targets) => {
  if (!gsap || !targets) return;
  const list = Array.isArray(targets) ? targets : [targets];
  list.forEach(t => {
    if (t && t.nodeType === 1) {
      try { gsap.killTweensOf(t); } catch { /* ignore */ }
    }
  });
};

// SECTION: CARD HOVER TILT
export function handleLobbyCardMouseMove(e) {
  if (prefersReducedMotion()) return;
  const card = e.currentTarget;
  const rect = card.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const centerX = rect.width / 2;
  const centerY = rect.height / 2;
  const rotateX = ((centerY - y) / centerY) * 7;
  const rotateY = ((x - centerX) / centerX) * 7;
  card.style.setProperty('--card-ty', '-8px');
  card.style.setProperty('--card-rx', `${rotateX.toFixed(2)}deg`);
  card.style.setProperty('--card-ry', `${rotateY.toFixed(2)}deg`);
}

export function handleLobbyCardMouseLeave(e) {
  const card = e.currentTarget;
  card.style.removeProperty('--card-ty');
  card.style.removeProperty('--card-rx');
  card.style.removeProperty('--card-ry');
}

// SECTION: OVERLAY EXIT ANIMATION
export function animateOverlayClose({
  overlayRef,
  cardsRef,
  backRef,
  isClosingRef,
  isTransitioningRef,
  onFinish
}) {
  if (isClosingRef.current || isTransitioningRef.current) return;
  if (prefersReducedMotion() || !overlayRef.current) {
    onFinish();
    return;
  }
  isClosingRef.current = true;
  const cards = getDomElements(cardsRef.current);
  const content = overlayRef.current?.querySelector?.('.modal-content');
  const header = content?.querySelector?.('.text-center');

  const complete = () => {
    try {
      onFinish();
    } finally {
      isClosingRef.current = false;
    }
  };

  loadGsap().then(gsap => {
    const overlay = overlayRef.current;
    if (!overlay || overlay.nodeType !== 1) {
      complete();
      return;
    }
    const tl = gsap.timeline({ onComplete: complete });
    if (cards.length > 0) {
      tl.to(cards, {
        y: 35,
        opacity: 0,
        scale: 0.96,
        duration: 0.28,
        stagger: 0.05,
        ease: 'power2.in'
      });
    }
    const headerAndBack = getDomElements([header, backRef.current]);
    if (headerAndBack.length > 0) {
      tl.to(headerAndBack, {
        y: -12,
        opacity: 0,
        duration: 0.22,
        ease: 'power2.in'
      }, 0);
    }
    tl.to(overlay, {
      opacity: 0,
      duration: 0.28,
      ease: 'power2.in'
    }, '-=0.15');
  }).catch(complete);
}
