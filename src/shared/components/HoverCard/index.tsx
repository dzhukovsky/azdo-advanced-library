import './index.scss';

import { autoUpdate, flip, shift, useFloating } from '@floating-ui/react-dom';
import { css } from 'azure-devops-ui/Util';
import {
  cloneElement,
  createContext,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

type Owner = (active: boolean) => void;

type HoverCardController = {
  contentElement: HTMLElement | null;
  enter: (owner: Owner, anchor: HTMLElement) => void;
  leave: () => void;
  keepOpen: () => void;
  close: () => void;
  release: (owner: Owner) => void;
};

const HoverCardContext = createContext<HoverCardController | null>(null);

const FADE_OUT_MS = 150;

type Target = { owner: Owner; anchor: HTMLElement };

export function HoverCardProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [contentElement, setContentElement] = useState<HTMLDivElement | null>(
    null,
  );
  const owner = useRef<Owner>();
  const pendingOwner = useRef<Owner>();
  const fading = useRef(false);
  const nextTarget = useRef<Target>();
  const timer = useRef<number>();

  const { refs, elements, floatingStyles } = useFloating({
    open,
    placement: 'top-start',
    whileElementsMounted: autoUpdate,
    middleware: [flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const controller = useMemo<HoverCardController>(() => {
    const cancel = () => {
      window.clearTimeout(timer.current);
      pendingOwner.current = undefined;
      fading.current = false;
      nextTarget.current = undefined;
      setLeaving(false);
    };

    const close = () => {
      cancel();
      owner.current?.(false);
      owner.current = undefined;
      refs.setReference(null);
      setOpen(false);
    };

    const show = ({ owner: next, anchor }: Target) => {
      cancel();
      if (owner.current !== next) {
        owner.current?.(false);
        owner.current = next;
        next(true);
      }
      refs.setReference(anchor);
      setOpen(true);
    };

    const fadeOut = (target?: Target) => {
      nextTarget.current = target;
      if (fading.current) {
        return;
      }
      fading.current = true;
      setLeaving(true);
      timer.current = window.setTimeout(() => {
        const settled = nextTarget.current;
        if (settled) {
          show(settled);
        } else {
          close();
        }
      }, FADE_OUT_MS);
    };

    return {
      contentElement,
      enter: (next, anchor) => {
        if (owner.current === next) {
          show({ owner: next, anchor });
        } else if (owner.current) {
          fadeOut({ owner: next, anchor });
        } else {
          cancel();
          pendingOwner.current = next;
          timer.current = window.setTimeout(
            () => show({ owner: next, anchor }),
            500,
          );
        }
      },
      leave: () => {
        if (owner.current) {
          fadeOut();
        } else {
          cancel();
        }
      },
      keepOpen: () => {
        if (owner.current) {
          cancel();
        }
      },
      close,
      release: (released) => {
        if (owner.current === released) {
          close();
        } else if (pendingOwner.current === released) {
          cancel();
        } else if (nextTarget.current?.owner === released) {
          nextTarget.current = undefined;
        }
      },
    };
  }, [contentElement, refs]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        controller.close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, controller]);

  useEffect(() => {
    const surface = elements.floating;
    if (!surface) {
      return;
    }
    surface.addEventListener('mouseenter', controller.keepOpen);
    surface.addEventListener('mouseleave', controller.leave);
    return () => {
      surface.removeEventListener('mouseenter', controller.keepOpen);
      surface.removeEventListener('mouseleave', controller.leave);
    };
  }, [elements.floating, controller]);

  return (
    <HoverCardContext.Provider value={controller}>
      {children}
      {createPortal(
        <div
          ref={refs.setFloating}
          className={css('hover-card-surface', leaving && 'leaving')}
          role="tooltip"
          hidden={!open}
          style={{
            ...floatingStyles,
            animationDuration: leaving ? `${FADE_OUT_MS}ms` : undefined,
          }}
        >
          <div ref={setContentElement} />
        </div>,
        document.body,
      )}
    </HoverCardContext.Provider>
  );
}

export type HoverCardProps = {
  renderContent: () => ReactNode;
  children: ReactElement<HTMLAttributes<HTMLElement>>;
};

export function HoverCard({ renderContent, children }: HoverCardProps) {
  const controller = useContext(HoverCardContext);
  const [active, setActive] = useState(false);
  const release = controller?.release;

  useEffect(() => () => release?.(setActive), [release]);

  if (!controller) {
    throw new Error('HoverCard must be rendered inside a HoverCardProvider');
  }

  const { onMouseEnter, onMouseLeave, onMouseDown } = children.props;
  const stopPropagation = (event: React.SyntheticEvent) =>
    event.stopPropagation();

  return (
    <>
      {cloneElement(children, {
        onMouseEnter: (event) => {
          onMouseEnter?.(event);
          controller.enter(setActive, event.currentTarget);
        },
        onMouseLeave: (event) => {
          onMouseLeave?.(event);
          controller.leave();
        },
        onMouseDown: (event) => {
          onMouseDown?.(event);
          controller.close();
        },
      })}
      {active &&
        controller.contentElement &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: the handlers only keep events inside the card from bubbling through the portal into the host table
          <div
            className="hover-card"
            onMouseDown={stopPropagation}
            onPointerDown={stopPropagation}
            onClick={stopPropagation}
            onDoubleClick={stopPropagation}
            onKeyDown={stopPropagation}
          >
            {renderContent()}
          </div>,
          controller.contentElement,
        )}
    </>
  );
}
