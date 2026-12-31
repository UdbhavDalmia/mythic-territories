import { useEffect } from 'react';
import { loadGsap } from '../services/gsap.js';
import {
  prefersReducedMotion,
  getDomElements,
  safeKillTweens
} from '../services/lobbyEffects.js';

/**
 * Shared GSAP enter/crossfade lifecycle for Lobby overlays (ModeSelect and Multiplayer).
 */
export function useOverlayTransition({
  active,
  overlayRef,
  cardsRef,
  backRef,
  isClosingRef,
  isTransitioningRef,
  transitionDirectionRef,
  expectedSwapDirection,
  swapDir,
  fromOverlayRef,
  fromCardsRef,
  fromBackRef,
  onSwapComplete,
  onEscape
}) {
  useEffect(() => {
    if (!active) return undefined;
    isClosingRef.current = false;

    const isSwap = transitionDirectionRef.current === expectedSwapDirection;
    if (isSwap) transitionDirectionRef.current = null;

    let mounted = true;
    loadGsap().then((gsap) => {
      if (!mounted) return;
      const toOverlay = overlayRef.current;
      const toCards = getDomElements(cardsRef.current);
      const toHeader = toOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
      const toFooter = toOverlay?.querySelector?.('.modal-content')?.querySelector?.('.modal-footer');
      const toBack = backRef.current?.nodeType === 1 ? backRef.current : null;
      const toFoot = toFooter?.nodeType === 1 ? toFooter : toBack;

      if (prefersReducedMotion()) {
        if (isSwap) {
          onSwapComplete?.();
          isTransitioningRef.current = false;
        }
        const targets = getDomElements([toOverlay, ...toCards, toHeader, toFoot]);
        if (targets.length > 0) gsap.set(targets, { opacity: 1, y: 0, scale: 1 });
        return;
      }

      if (isSwap) {
        const fromOverlay = fromOverlayRef.current;
        const fromCards = getDomElements(fromCardsRef.current);
        const fromHeader = fromOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
        const fromFooter = fromOverlay?.querySelector?.('.modal-content')?.querySelector?.('.modal-footer');
        const fromBack = fromBackRef.current?.nodeType === 1 ? fromBackRef.current : null;
        const fromFoot = fromFooter?.nodeType === 1 ? fromFooter : fromBack;

        if (fromOverlay?.nodeType === 1) gsap.set(fromOverlay, { opacity: 1 });
        if (toOverlay?.nodeType === 1) gsap.set(toOverlay, { opacity: 1 });
        if (toHeader?.nodeType === 1) gsap.set(toHeader, { opacity: 0, y: swapDir * 14 });
        if (toCards.length > 0) gsap.set(toCards, { opacity: 0, y: swapDir * 18, scale: 0.98 });
        if (toFoot) gsap.set(toFoot, { opacity: 0, y: swapDir * 10 });

        const tl = gsap.timeline({
          onComplete: () => {
            onSwapComplete?.();
            isTransitioningRef.current = false;
            const clearTargets = getDomElements([...toCards, toHeader, toFoot, toBack]);
            if (clearTargets.length > 0) gsap.set(clearTargets, { clearProps: 'transform' });
          }
        });

        if (fromCards.length > 0) {
          tl.to(fromCards, { y: -swapDir * 18, opacity: 0, scale: 0.98, duration: 0.2, stagger: 0.025, ease: 'power2.in' }, 0);
        }
        const fromHeadAndBack = getDomElements([fromHeader, fromFoot]);
        if (fromHeadAndBack.length > 0) {
          tl.to(fromHeadAndBack, { y: -swapDir * 12, opacity: 0, duration: 0.18, ease: 'power2.in' }, 0);
        }
        if (toHeader?.nodeType === 1) tl.to(toHeader, { opacity: 1, y: 0, duration: 0.32, ease: 'power3.out' }, 0.18);
        if (toCards.length > 0) tl.to(toCards, { opacity: 1, y: 0, scale: 1, duration: 0.36, stagger: 0.045, ease: 'power3.out' }, 0.2);
        if (toFoot) tl.to(toFoot, { opacity: 1, y: 0, duration: 0.3, ease: 'power3.out' }, 0.24);
      } else {
        if (!toOverlay) return;
        const initialTargets = getDomElements([toOverlay, ...toCards]);
        if (initialTargets.length > 0) gsap.set(initialTargets, { opacity: 0 });
        if (toHeader?.nodeType === 1) gsap.set(toHeader, { opacity: 0, y: 20 });
        if (toBack) gsap.set(toBack, { opacity: 0, y: 15 });

        const tl = gsap.timeline();
        if (toOverlay.nodeType === 1) tl.to(toOverlay, { opacity: 1, duration: 0.35, ease: 'power2.out' });
        if (toHeader?.nodeType === 1) tl.to(toHeader, { opacity: 1, y: 0, duration: 0.5, ease: 'expo.out' }, '-=0.2');
        if (toCards.length > 0) {
          tl.fromTo(
            toCards,
            { y: 50, opacity: 0, scale: 0.95 },
            { y: 0, opacity: 1, scale: 1, duration: 0.7, stagger: 0.12, ease: 'expo.out', clearProps: 'transform' },
            toHeader?.nodeType === 1 ? '-=0.35' : 0
          );
        }
        if (toBack) tl.to(toBack, { opacity: 1, y: 0, duration: 0.45, ease: 'expo.out' }, '-=0.4');
      }

      const backArrow = toBack?.querySelector?.('.back-arrow-icon');
      if (backArrow?.nodeType === 1) {
        gsap.to(backArrow, { x: -3, repeat: -1, yoyo: true, duration: 0.65, ease: 'sine.inOut' });
      }
    }).catch(() => {
      if (isSwap) {
        onSwapComplete?.();
        isTransitioningRef.current = false;
      }
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isTransitioningRef.current) onEscape?.();
    };
    window.addEventListener('keydown', handleKeyDown);

    const capturedCards = cardsRef.current;
    const capturedOverlay = overlayRef.current;
    const capturedBack = backRef.current;
    return () => {
      mounted = false;
      window.removeEventListener('keydown', handleKeyDown);
      loadGsap().then((gsap) => {
        const cards = getDomElements(capturedCards);
        const header = capturedOverlay?.querySelector?.('.modal-content')?.querySelector?.('.text-center');
        const backArrow = capturedBack?.querySelector?.('.back-arrow-icon');
        safeKillTweens(gsap, [capturedOverlay, ...cards, backArrow, header, capturedBack]);
      }).catch(() => {});
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
