'use client';

import React from 'react';
import {
  BookOpen,
  Code2,
  ExternalLink,
  FileText,
  GraduationCap,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import type { ResourceKind, TaskResource } from '@/types';

const ICON: Record<ResourceKind, React.ComponentType<{ className?: string }>> = {
  doc: BookOpen,
  article: FileText,
  video: Video,
  repo: Code2,
  course: GraduationCap,
  tool: Wrench,
};

const LABEL: Record<ResourceKind, string> = {
  doc: 'Docs',
  article: 'Article',
  video: 'Video',
  repo: 'Code',
  course: 'Course',
  tool: 'Tool',
};

/**
 * What the research agent found, as things you open.
 *
 * The whole row is the link, because the only reason this list exists is to be
 * clicked through to. Everything else — the kind, the domain, the sentence
 * saying why — is there so the decision to click can be made without clicking,
 * which is the difference between a reading list and a tab explosion.
 *
 * `target="_blank"` is the one defensible use of it in this product: the person
 * is mid-task on a page that holds their place, and replacing it with docs is
 * how the place gets lost.
 */
export const ResourceList: React.FC<{
  resources: TaskResource[];
  /** Absent in the transcript, present where the list is owned and editable. */
  onRemove?: (resourceId: string) => void;
  compact?: boolean;
}> = ({ resources, onRemove, compact = false }) => {
  if (!resources.length) return null;

  return (
    <ul className="rl" data-compact={compact ? 'true' : 'false'}>
      {resources.map((resource) => {
        const Icon = ICON[resource.kind] ?? FileText;
        return (
          <li key={resource.id} className="rl-item">
            <a
              className="rl-hit"
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="rl-icon" data-kind={resource.kind} aria-hidden>
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className="rl-body">
                <span className="rl-title">{resource.title}</span>
                <span className="rl-meta">
                  <span className="rl-kind">{LABEL[resource.kind] ?? 'Link'}</span>
                  {resource.source && <span>{resource.source}</span>}
                  {resource.minutes ? <span>{resource.minutes} min</span> : null}
                </span>
                {!compact && resource.why && <span className="rl-why">{resource.why}</span>}
              </span>
              <ExternalLink className="rl-out h-3.5 w-3.5" aria-hidden />
            </a>

            {onRemove && (
              <button
                type="button"
                className="rl-drop"
                onClick={() => onRemove(resource.id)}
                title={`Remove ${resource.title}`}
              >
                <X className="h-3 w-3" aria-hidden />
                <span className="sr-only">Remove {resource.title}</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};
