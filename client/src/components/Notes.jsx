import { useState, useEffect } from 'react';
import { getMotionPreference } from '../services/motionPreference.js';
import '@/styles/notes.css';
import { ChevronDown } from 'lucide-react';
import MenuPageShell from './MenuPageShell.jsx';
import {
  UPCOMING_PATCHES,
  PATCHES,
  HISTORICAL_PATCHES,
  versionId,
  ReleaseCard
} from '../data/patchNotes.jsx';
import { markPatchNotesAsViewed } from '../services/patchTracking.js';

const resolveTargetPatch = () => {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const rawQuery = params.get('version') || params.get('v') || params.get('patch');
  const rawHash = window.location.hash.replace(/^#/, '');
  const candidate = rawQuery || rawHash;
  if (!candidate) return null;

  const allPatches = [...UPCOMING_PATCHES, ...PATCHES, ...HISTORICAL_PATCHES];
  const clean = candidate.trim().toLowerCase().replace(/^v/, '').replace(/^version-/, '');

  const exact = allPatches.find(p => p.version.toLowerCase() === candidate.toLowerCase() || p.version.toLowerCase() === clean);
  if (exact) return exact;

  const cleanNum = clean.replace(/[^0-9.]+/g, '');
  if (cleanNum) {
    const numMatch = allPatches.find(p => {
      const pClean = p.version.toLowerCase().replace(/[^0-9.]+/g, '');
      return pClean === cleanNum || pClean.startsWith(cleanNum) || cleanNum.startsWith(pClean);
    });
    if (numMatch) return numMatch;
  }

  return allPatches.find(p => versionId(p.version) === candidate.toLowerCase() || versionId(p.version) === `version-${clean}`) || null;
};

export default function Notes({ navigateTo }) {
  const initialTarget = resolveTargetPatch();
  const archivedVersionRequested = initialTarget ? HISTORICAL_PATCHES.some((patch) => patch.version === initialTarget.version) : false;
  const initialVersion = initialTarget ? initialTarget.version : PATCHES[0]?.version;
  const [showArchive, setShowArchive] = useState(archivedVersionRequested);
  const [expandedVersions, setExpandedVersions] = useState(() => new Set(initialVersion ? [initialVersion] : []));
  const [targetedVersion, setTargetedVersion] = useState(initialTarget ? initialTarget.version : null);

  const scrollToVersion = (version) => {
    if (!version) return () => {};
    const targetId = versionId(version);
    const scroll = () => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({
          behavior: (getMotionPreference() === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth',
          block: 'start'
        });
      }
    };
    const f1 = window.requestAnimationFrame(scroll);
    const t1 = setTimeout(scroll, 120);
    const t2 = setTimeout(scroll, 420);
    return () => {
      window.cancelAnimationFrame(f1);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  };

  useEffect(() => {
    markPatchNotesAsViewed();
  }, []);

  useEffect(() => {
    if (targetedVersion) {
      return scrollToVersion(targetedVersion);
    }
    return undefined;
  }, [targetedVersion]);

  useEffect(() => {
    const handleUrlChange = () => {
      const patch = resolveTargetPatch();
      if (patch) {
        if (HISTORICAL_PATCHES.some(p => p.version === patch.version)) {
          setShowArchive(true);
        }
        setExpandedVersions(prev => new Set([...prev, patch.version]));
        setTargetedVersion(patch.version);
      }
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  const openVersion = (version, archived = false) => {
    if (archived) setShowArchive(true);
    const isCurrentlyOpen = expandedVersions.has(version);

    if (isCurrentlyOpen) {
      setExpandedVersions(new Set());
      setTargetedVersion(null);
      const url = new URL(window.location.href);
      url.searchParams.set('page', 'notes');
      url.searchParams.delete('version');
      url.searchParams.delete('v');
      url.searchParams.delete('patch');
      url.hash = '';
      window.history.replaceState({}, '', url);
    } else {
      setExpandedVersions(new Set([version]));
      setTargetedVersion(version);
      const url = new URL(window.location.href);
      url.searchParams.set('page', 'notes');
      url.searchParams.set('version', version);
      window.history.replaceState({}, '', url);
    }
  };

  return (
    <MenuPageShell
      activeRoute="NOTES"
      headerLabel="Changelog"
      containerWidthClass="max-w-2xl lg:max-w-4xl xl:max-w-5xl"
      fixedHeader
      selectText
      navigateTo={navigateTo}
    >
      {({ handleNavigate }) => (
        <main className="relative z-10 flex-1 max-w-2xl lg:max-w-4xl xl:max-w-5xl w-full mx-auto px-6 sm:px-8 pt-[100px] pb-16 flex flex-col">
          <div className="mb-14 relative">
            <div className="flex items-center gap-2 mb-3">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span className="text-[10px] uppercase font-bold tracking-[0.25em] text-amber-400">Chronicles of the Realm</span>
            </div>
            <h1 className="font-almendra text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-wide">
              Patch Notes &amp; Updates
            </h1>
          </div>

          <section aria-label="Released updates">
            {UPCOMING_PATCHES.length > 0 && (
              <section className="mb-14 pb-8 border-b border-outline/25">
                <div className="mb-4 font-label-caps text-[10px] tracking-[0.28em] uppercase text-sky-300/90">
                  Upcoming
                </div>
                <div className="divide-y divide-slate-800/80">
                  {UPCOMING_PATCHES.map((patch) => (
                    <ReleaseCard
                      key={patch.version}
                      patch={patch}
                      upcoming
                      expanded={expandedVersions.has(patch.version)}
                      targeted={targetedVersion === patch.version}
                      onToggle={() => openVersion(patch.version)}
                      onViewRules={() => handleNavigate('GUIDE')}
                    />
                  ))}
                </div>
              </section>
            )}
            <div className="mb-4 font-label-caps text-[10px] tracking-[0.28em] uppercase text-on-surface-variant/80">
              Releases
            </div>
            <div className="divide-y divide-slate-800/90">
              {PATCHES.map((patch, index) => (
                <ReleaseCard
                  key={patch.version}
                  patch={patch}
                  featured={index === 0}
                  targeted={targetedVersion === patch.version}
                  expanded={expandedVersions.has(patch.version)}
                  onToggle={() => openVersion(patch.version)}
                  onViewRules={() => handleNavigate('GUIDE')}
                />
              ))}
            </div>
          </section>

          <section className="mt-14 pt-10 border-t border-slate-800/90" aria-label="Historical release archive">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">Earlier releases</span>
              <button
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                onClick={() => setShowArchive((current) => !current)}
                aria-expanded={showArchive}
              >
                <span>{showArchive ? 'Hide archive' : `View ${HISTORICAL_PATCHES.length} older updates`}</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showArchive ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </div>

            <div className={`note-accordion-wrapper -mx-4 ${showArchive ? 'open' : ''}`}>
              <div className="note-accordion-inner px-4 py-2">
                <div className="note-accordion-content pt-4">
                  <div className="divide-y divide-slate-800">
                    {HISTORICAL_PATCHES.map((patch) => (
                      <ReleaseCard
                        key={patch.version}
                        patch={patch}
                        archived
                        targeted={targetedVersion === patch.version}
                        expanded={expandedVersions.has(patch.version)}
                        onToggle={() => openVersion(patch.version, true)}
                        onViewRules={() => handleNavigate('GUIDE')}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      )}
    </MenuPageShell>
  );
}
