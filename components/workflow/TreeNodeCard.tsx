'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Check, Lock, Minus } from 'lucide-react';
import { RAIL_IN, type TreeNode } from '@/lib/canvasTree';

export interface TreeNodeData extends Record<string, unknown> {
  node: TreeNode;
  folded: boolean;
  /** Wears the `Now` flag: it is the promoted action, or has it folded away inside. */
  flagged: boolean;
  renaming: boolean;
  /** Outside the focus: blurred until hovered, so the focused branch is what reads. */
  dim: boolean;
}

const STATE_WORDS: Record<TreeNode['state'], string> = {
  done: 'Complete.',
  locked: 'Locked.',
  current: 'This holds your next action.',
  available: 'Available.',
};

/**
 * One node of the tree, at any depth.
 *
 * One component for every level, sized by level: a milestone, a task and a
 * micro-step are the same kind of thing to the person reading them — a name,
 * a size, a state — and where a node stands in its tree already says which
 * it is. The shape says it too: a milestone is a rounded card, a task leans,
 * and a step is a plain row.
 */
export const TreeNodeCard: React.FC<NodeProps> = ({ data, selected }) => {
  const { node, folded, flagged, renaming, dim } = data as TreeNodeData;
  const [draft, setDraft] = useState(node.title);
  const inputRef = useRef<HTMLInputElement>(null);

  /* Seeded when renaming begins, not mirrored from the prop — mirroring fought
     the person typing the moment an optimistic rename landed back as a prop. */
  useEffect(() => {
    if (!renaming) return;
    const el = inputRef.current;
    if (!el) return;
    setDraft(node.title);
    el.focus();
    el.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renaming]);

  const commit = (title: string) => {
    const next = title.trim();
    inputRef.current?.dispatchEvent(
      new CustomEvent('rc:rename-commit', {
        detail: { id: node.id, title: next || node.title },
        bubbles: true,
      })
    );
  };

  const branches = node.childIds.length;
  const pct = node.totalCount
    ? Math.round((node.doneCount / node.totalCount) * 100)
    : 0;

  return (
    <div
      className="tn"
      data-kind={node.kind}
      data-state={node.state}
      data-route={node.route}
      data-selected={selected ? 'true' : 'false'}
      data-now={flagged ? 'true' : 'false'}
      data-dim={dim ? 'true' : 'false'}
      role="button"
      tabIndex={0}
      title={node.subtitle}
      aria-label={`${node.kind}: ${node.title}. ${node.subtitle}. ${STATE_WORDS[node.state]}${
        branches ? (folded ? ` ${branches} folded inside.` : '') : ''
      }`}
    >
      {/* Where the rails attach. Never connectable — in a tree a node's
          parent is what it is inside, not something drawn by hand. A rail
          drops from a milestone's or a task's foot, near its right edge, and
          turns in to the left side of each child. */}
      {(node.kind === 'task' || node.kind === 'step') && (
        <Handle
          type="target"
          id="in"
          position={Position.Left}
          isConnectable={false}
          className="tn-port"
        />
      )}
      {(node.kind === 'milestone' || node.kind === 'task') && (
        <Handle
          type="source"
          id="down"
          position={Position.Bottom}
          isConnectable={false}
          className="tn-port"
          style={{ left: `calc(100% - ${RAIL_IN}px)` }}
        />
      )}

      {node.kind !== 'roadmap' && (
        <span className="tn-mark" aria-hidden>
          {node.state === 'done' && <Check className="h-3.5 w-3.5" />}
          {node.state === 'locked' && <Lock className="h-3.5 w-3.5" />}
        </span>
      )}

      <span className="tn-body">
        {renaming ? (
          <input
            ref={inputRef}
            className="tn-rename nodrag nopan"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commit(draft)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commit(draft);
              if (e.key === 'Escape') commit(node.title);
            }}
            aria-label={`Rename ${node.title}`}
          />
        ) : (
          <span className="tn-title">{node.title}</span>
        )}
        <span className="tn-sub">
          {node.subtitle}
          {node.fitCount !== undefined && (
            <>
              {' · '}
              <span className="tn-fit" data-none={node.fitCount === 0}>
                {node.fitCount} fit
              </span>
            </>
          )}
        </span>
      </span>

      {flagged && (
        <span className="tn-flag" aria-hidden>
          Now
        </span>
      )}

      {node.totalCount > 1 && node.state !== 'locked' && (
        <span className="tn-progress" aria-hidden>
          <span className="tn-progress-fill" style={{ width: `${pct}%` }} />
        </span>
      )}

      {/* On the rail, at the foot, where the node's contents grow from. */}
      {branches > 0 && node.kind !== 'roadmap' && (
        <button
          type="button"
          className="tn-fold nodrag nopan"
          data-folded={folded ? 'true' : 'false'}
          aria-expanded={!folded}
          title={folded ? `Unfold ${branches}` : 'Fold this branch'}
          onClick={(event) => {
            event.stopPropagation();
            event.currentTarget.dispatchEvent(
              new CustomEvent('rc:toggle', { detail: { id: node.id }, bubbles: true })
            );
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {folded ? (
            <span className="tn-fold-count">{branches}</span>
          ) : (
            <Minus className="h-3 w-3" aria-hidden />
          )}
          <span className="sr-only">
            {folded ? `Unfold ${node.title}` : `Fold ${node.title}`}
          </span>
        </button>
      )}
    </div>
  );
};
