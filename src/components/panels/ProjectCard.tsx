import { CLUSTER_DISPLAY, projects, TOUR_ORDER, type Project } from '@/data/projects';
import { repoStats } from '@/data/repoStats.generated';
import type { ActivePanel } from '@/scene/activePanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KvmPorts } from './KvmPorts';
import { PanelShell } from './PanelShell';
import { StackChip } from './StackChip';

interface ProjectCardProps {
  project: Project | null;
  onClose: () => void;
  onNavigate: (target: ActivePanel) => void;
}

// Matches the close transition in Panel.css, so the last project stays
// rendered until the chassis has retracted.
const CLOSE_MS = 240;

// Resolve a repo URL → "<owner>/<name>" slug, the same key the
// build-time stats script uses.
function repoSlug(url: string | undefined): string | null {
  if (!url) return null;
  const m = url.match(/github\.com\/([^/]+\/[^/?#]+)/);
  return m ? m[1].replace(/\.git$/, '') : null;
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const days = Math.max(0, Math.round((Date.now() - then) / 86_400_000));
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
}

export function ProjectCard({ project, onClose, onNavigate }: ProjectCardProps) {
  const open = project !== null;

  // Keep the last project on screen while the panel closes, then drop it
  // so the hidden video stops decoding.
  const [shown, setShown] = useState<Project | null>(project);
  if (project && project !== shown) setShown(project);
  useEffect(() => {
    if (project) return;
    const id = window.setTimeout(() => setShown(null), CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [project]);

  // The demo loops, so it needs a pause control (WCAG 2.2.2). Visitors who
  // ask for reduced motion start with it paused.
  const videoRef = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
  );
  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play();
      setPaused(false);
      return;
    }
    video.pause();
    setPaused(true);
  };

  const slug = shown ? repoSlug(shown.links.repo) : null;
  const stats = slug ? repoStats[slug] : null;

  // Aisle neighbours for prev/next. Wraps around so the user can keep
  // paging through projects without ever closing the panel.
  const { prevProject, nextProject } = useMemo(() => {
    if (!shown) return { prevProject: null, nextProject: null };
    const idx = TOUR_ORDER.indexOf(shown.id as (typeof TOUR_ORDER)[number]);
    if (idx === -1) return { prevProject: null, nextProject: null };
    const total = TOUR_ORDER.length;
    const prevId = TOUR_ORDER[(idx - 1 + total) % total];
    const nextId = TOUR_ORDER[(idx + 1) % total];
    return {
      prevProject: projects.find((p) => p.id === prevId) ?? null,
      nextProject: projects.find((p) => p.id === nextId) ?? null,
    };
  }, [shown]);

  // Left and right arrows page through the racks while the card is open,
  // the keyboard counterpart of the prev/next keys. A control that already
  // used the key (the port keys) keeps it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target =
        e.key === 'ArrowLeft' ? prevProject : e.key === 'ArrowRight' ? nextProject : null;
      if (!target) return;
      e.preventDefault();
      onNavigate({ kind: 'project', projectId: target.id });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, prevProject, nextProject, onNavigate]);

  const tray = shown && (
    <nav className="kvm__nav" aria-label="Project navigation">
      <KvmPorts activeId={shown.id} onNavigate={onNavigate} />
      <span className="kvm__step">
        {prevProject && (
          <button
            type="button"
            className="kvm__step-btn"
            onClick={() => onNavigate({ kind: 'project', projectId: prevProject.id })}
            aria-label={`Previous rack: ${prevProject.name}`}
            aria-keyshortcuts="ArrowLeft"
            title={prevProject.name}
          >
            <span aria-hidden>←</span>
          </button>
        )}
        {nextProject && (
          <button
            type="button"
            className="kvm__step-btn"
            onClick={() => onNavigate({ kind: 'project', projectId: nextProject.id })}
            aria-label={`Next rack: ${nextProject.name}`}
            aria-keyshortcuts="ArrowRight"
            title={nextProject.name}
          >
            <span aria-hidden>→</span>
          </button>
        )}
      </span>
    </nav>
  );

  const portIndex = shown ? TOUR_ORDER.indexOf(shown.id as (typeof TOUR_ORDER)[number]) : -1;
  const osd =
    shown && portIndex >= 0
      ? `PORT ${String(portIndex + 1).padStart(2, '0')}  ${CLUSTER_DISPLAY[shown.cluster].toUpperCase()}`
      : undefined;

  return (
    <PanelShell
      open={open}
      title={shown?.name ?? 'Project'}
      onClose={onClose}
      variantClass="panel--project"
      tray={tray}
      osd={osd}
      accent={shown?.color}
    >
      {shown && (
        <>
          {(shown.demo || shown.image) && (
            <div className="project-card__media">
              {/* Shimmer underneath the media so the box isn't blank
                  before the first frame decodes. */}
              <div className="project-card__media-skeleton" aria-hidden />
              {shown.demo ? (
                <>
                  {/* H.264 first: every device decodes it in hardware, while
                      VP9 falls back to the CPU on Safari and older Macs and
                      competes with the 3D scene. Keyed so switching racks
                      loads the new sources. */}
                  <video
                    key={shown.demo}
                    ref={videoRef}
                    className="panel__hero panel__hero--video"
                    autoPlay={!paused}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    aria-label={`${shown.name} demo loop`}
                  >
                    <source src={shown.demo.replace(/\.webm$/, '.mp4')} type="video/mp4" />
                    <source src={shown.demo} type="video/webm" />
                  </video>
                  <button type="button" className="project-card__playback" onClick={togglePlayback}>
                    {paused ? 'play' : 'pause'}
                    <span className="sr-only"> demo</span>
                  </button>
                </>
              ) : (
                <picture>
                  <source srcSet={shown.image?.replace(/\.png$/, '.webp')} type="image/webp" />
                  <img
                    src={shown.image}
                    alt={`${shown.name} banner`}
                    loading="lazy"
                    decoding="async"
                    className="panel__hero"
                  />
                </picture>
              )}
            </div>
          )}

          <div className="project-card__text">
            {shown.headline && <p className="project-card__headline">{shown.headline}</p>}

            <p className="project-card__blurb">{shown.blurb}</p>

            <p className="project-card__meta">
              {CLUSTER_DISPLAY[shown.cluster]} wing
              {slug && (
                <>
                  <span className="project-card__meta-rule" aria-hidden>
                    |
                  </span>
                  <span className="sr-only">, </span>
                  {slug}
                </>
              )}
            </p>

            <ul className="project-card__chips" aria-label="Stack">
              {shown.stack.map((tag) => (
                <li key={tag}>
                  <StackChip tag={tag} />
                </li>
              ))}
            </ul>

            {(shown.links.live || shown.links.repo || shown.links.paper || stats) && (
              <div className="project-card__actions">
                {shown.links.live && (
                  <a
                    className="project-card__cta project-card__cta--primary"
                    href={shown.links.live}
                    target="_blank"
                    rel="noreferrer"
                  >
                    open live demo
                    <span aria-hidden>→</span>
                  </a>
                )}
                {shown.links.repo && (
                  <a
                    className="project-card__cta project-card__cta--secondary"
                    href={shown.links.repo}
                    target="_blank"
                    rel="noreferrer"
                  >
                    view source
                  </a>
                )}
                {shown.links.paper && (
                  <a
                    className="project-card__cta project-card__cta--secondary"
                    href={shown.links.paper}
                    target="_blank"
                    rel="noreferrer"
                  >
                    read the preprint
                  </a>
                )}
                {stats && (
                  <span className="project-card__repo">
                    <span className="project-card__repo-stat">
                      <span aria-hidden>★</span> {stats.stars}
                      <span className="sr-only"> stars</span>
                    </span>
                    <span className="project-card__repo-stat">
                      pushed {relativeTime(stats.pushed_at)}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </PanelShell>
  );
}
