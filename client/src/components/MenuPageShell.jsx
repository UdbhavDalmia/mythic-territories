import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, ScrollText, Settings as SettingsIcon } from 'lucide-react';
import { loadGsap } from '../services/gsap.js';
import { getMotionPreference } from '../services/motionPreference.js';

export function useMenuPageTransition(navigateTo) {
  const pageRef = useRef(null);

  useLayoutEffect(() => {
    let active = true;
    let entrance = null;
    const reduced = getMotionPreference() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      if (pageRef.current) pageRef.current.style.opacity = '1';
      return undefined;
    }
    loadGsap().then((gsap) => {
      if (!active || !pageRef.current) return;
      entrance = gsap.fromTo(
        pageRef.current,
        { opacity: 0, y: 15 },
        { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', clearProps: 'transform' }
      );
    }).catch(() => {
      if (active && pageRef.current) pageRef.current.style.opacity = '1';
    });
    return () => {
      active = false;
      if (entrance) entrance.kill();
    };
  }, []);

  const handleNavigate = (dest) => {
    const reduced = getMotionPreference() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      navigateTo(dest);
      return;
    }
    loadGsap().then((gsap) => {
      if (pageRef.current) {
        gsap.to(pageRef.current, {
          opacity: 0,
          y: -15,
          duration: 0.25,
          ease: 'power2.in',
          onComplete: () => navigateTo(dest)
        });
      } else {
        navigateTo(dest);
      }
    }).catch(() => navigateTo(dest));
  };

  return { pageRef, handleNavigate };
}

export default function MenuPageShell({
  activeRoute,
  headerLabel,
  containerWidthClass = 'max-w-2xl',
  fixedHeader = false,
  selectText = false,
  navigateTo,
  children
}) {
  const { pageRef, handleNavigate } = useMenuPageTransition(navigateTo);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (!fixedHeader) return undefined;
    const onScroll = () => setIsScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [fixedHeader]);

  const footerItems = [
    { route: 'GUIDE', href: '/rules', label: 'Rules', Icon: BookOpen },
    { route: 'NOTES', href: '/notes', label: 'Updates', Icon: ScrollText },
    { route: 'SETTINGS', href: '/?page=settings', label: 'Settings', Icon: SettingsIcon }
  ];

  return (
    <>
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, width: '100vw', height: '100vh', zIndex: 0 }}
      >
        <img
          src="/images/menu-bg.webp"
          alt=""
          className="w-full h-full object-cover object-center pointer-events-none select-none opacity-25"
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
          fetchPriority="high"
          decoding="async"
        />
        <div className="absolute inset-0 bg-void-black/82" />
        <div className="absolute inset-y-0 left-0 w-1/2 bg-[radial-gradient(circle_at_0%_50%,rgba(56,189,248,0.14),transparent_62%)]" />
        <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_100%_50%,rgba(249,115,22,0.14),transparent_62%)]" />
      </div>

      <div
        ref={pageRef}
        className={`relative z-10 min-h-screen min-h-[100dvh] flex flex-col justify-between text-pure-snow ${selectText ? 'select-text' : 'select-none overflow-x-hidden overflow-y-auto'} font-sans`}
        style={{ opacity: 0 }}
      >
        <header
          className={
            fixedHeader
              ? `w-full h-[52px] flex items-center border-b backdrop-blur-md fixed top-0 inset-x-0 z-40 transition-colors duration-300 ${isScrolled ? 'bg-void-black/48 border-outline/15' : 'bg-void-black/90 border-outline/20'}`
              : 'w-full border-b border-outline/20 bg-void-black/72 backdrop-blur-md sticky top-0 z-40 shrink-0'
          }
        >
          <div className={`w-full ${containerWidthClass} mx-auto px-6 ${fixedHeader ? '' : 'py-4'} flex items-center justify-between`}>
            <a
              href="/"
              onClick={(e) => { e.preventDefault(); handleNavigate('LOBBY'); }}
              className="group flex items-center gap-2 font-label-caps text-xs tracking-[0.22em] uppercase text-on-surface-variant hover:text-ember-gold transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
              <span>Back</span>
            </a>
            <span className="font-label-caps text-[10px] uppercase tracking-[0.3em] text-on-surface-variant/80">{headerLabel}</span>
          </div>
        </header>

        {typeof children === 'function' ? children({ handleNavigate }) : children}

        <footer className="relative z-10 w-full border-t border-outline/20 bg-void-black/60 backdrop-blur-xs py-4 sm:py-5 font-label-caps text-[11px] tracking-[0.18em] uppercase text-on-surface-variant shrink-0">
          <div className={`${containerWidthClass} mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4`}>
            <span className="text-on-surface-variant/70">Mythic Territories</span>
            <div className="flex gap-6">
              {footerItems.map(({ route, href, label, Icon }) => (
                <a
                  key={route}
                  href={href}
                  onClick={(e) => { e.preventDefault(); handleNavigate(route); }}
                  className={
                    activeRoute === route
                      ? 'text-ember-gold transition-colors cursor-pointer flex items-center gap-1.5 font-semibold'
                      : 'hover:text-pure-snow transition-colors cursor-pointer flex items-center gap-1.5'
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </a>
              ))}
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
