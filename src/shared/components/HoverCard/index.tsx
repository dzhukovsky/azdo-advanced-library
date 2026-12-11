import './index.scss';

import {
  autoUpdate,
  flip,
  hide,
  shift,
  useFloating,
} from '@floating-ui/react-dom';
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
  leave: (owner: Owner) => void;
  enterCard: () => void;
  leaveCard: (to: EventTarget | null) => void;
  pin: () => void;
  close: () => void;
  release: (owner: Owner) => void;
};

const HoverCardContext = createContext<HoverCardController | null>(null);

const FADE_OUT_MS = 150;

type Target = { owner: Owner; anchor: HTMLElement };

const isWithin = (node: EventTarget | null, target?: Target) =>
  !!target && node instanceof Node && target.anchor.contains(node);

const canScroll = (
  overflow: string,
  position: number,
  max: number,
  delta: number,
) =>
  /auto|scroll|overlay/.test(overflow) &&
  (delta > 0 ? position < max - 1 : delta < 0 && position > 0);

const scrollerFor = (anchor: Element, left: number, top: number) => {
  for (
    let element = anchor.parentElement;
    element;
    element = element.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(element);
    if (
      canScroll(
        overflowY,
        element.scrollTop,
        element.scrollHeight - element.clientHeight,
        top,
      ) ||
      canScroll(
        overflowX,
        element.scrollLeft,
        element.scrollWidth - element.clientWidth,
        left,
      )
    ) {
      return element;
    }
  }
};

export function HoverCardProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [contentElement, setContentElement] = useState<HTMLDivElement | null>(
    null,
  );
  const shown = useRef<Target>();
  const pendingOwner = useRef<Owner>();
  const fading = useRef(false);
  const pinned = useRef(false);
  const nextTarget = useRef<Target>();
  const timer = useRef<number>();

  const { refs, elements, floatingStyles, middlewareData } = useFloating({
    open,
    strategy: 'fixed',
    placement: 'top-start',
    whileElementsMounted: autoUpdate,
    middleware: [flip({ padding: 8 }), shift({ padding: 8 }), hide()],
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
      pinned.current = false;
      shown.current?.owner(false);
      shown.current = undefined;
      refs.setReference(null);
      setOpen(false);
    };

    const show = (target: Target) => {
      cancel();
      if (shown.current?.owner !== target.owner) {
        shown.current?.owner(false);
        target.owner(true);
      }
      shown.current = target;
      refs.setReference(target.anchor);
      setOpen(true);
    };

    const fadeOut = () => {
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
      enter: (owner, anchor) => {
        if (pinned.current) {
          return;
        }
        if (shown.current?.owner === owner) {
          show({ owner, anchor });
        } else if (shown.current) {
          nextTarget.current = { owner, anchor };
          fadeOut();
        } else {
          cancel();
          pendingOwner.current = owner;
          timer.current = window.setTimeout(() => show({ owner, anchor }), 500);
        }
      },
      leave: (owner) => {
        if (pinned.current) {
          return;
        }
        if (!shown.current) {
          if (pendingOwner.current === owner) {
            cancel();
          }
          return;
        }
        if (nextTarget.current?.owner === owner) {
          nextTarget.current = undefined;
        }
        fadeOut();
      },
      enterCard: () => {
        if (shown.current) {
          cancel();
        }
      },
      leaveCard: (to) => {
        if (
          shown.current &&
          !pinned.current &&
          !isWithin(to, shown.current) &&
          !isWithin(to, nextTarget.current)
        ) {
          fadeOut();
        }
      },
      pin: () => {
        if (shown.current) {
          cancel();
          pinned.current = true;
        }
      },
      close,
      release: (released) => {
        if (shown.current?.owner === released) {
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
    const surface = elements.floating;
    if (!open || !surface) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        controller.close();
      }
    };
    const onMouseDown = (event: MouseEvent) => {
      if (!(event.target instanceof Node && surface.contains(event.target))) {
        controller.close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown, true);
    };
  }, [open, elements.floating, controller]);

  useEffect(() => {
    const surface = elements.floating;
    if (!surface) {
      return;
    }
    const onMouseLeave = (event: MouseEvent) =>
      controller.leaveCard(event.relatedTarget);
    const onWheel = (event: WheelEvent) => {
      const anchor = refs.reference.current;
      if (event.ctrlKey || !(anchor instanceof Element)) {
        return;
      }
      const scroller = scrollerFor(anchor, event.deltaX, event.deltaY);
      if (!scroller) {
        return;
      }
      event.preventDefault();
      const [x, y] =
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? [scroller.clientWidth, scroller.clientHeight]
          : event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? [16, 16]
            : [1, 1];
      scroller.scrollBy({ left: event.deltaX * x, top: event.deltaY * y });
    };
    surface.addEventListener('mouseenter', controller.enterCard);
    surface.addEventListener('mouseleave', onMouseLeave);
    surface.addEventListener('mousedown', controller.pin);
    surface.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      surface.removeEventListener('mouseenter', controller.enterCard);
      surface.removeEventListener('mouseleave', onMouseLeave);
      surface.removeEventListener('mousedown', controller.pin);
      surface.removeEventListener('wheel', onWheel);
    };
  }, [elements.floating, controller, refs]);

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
            visibility: middlewareData.hide?.referenceHidden
              ? 'hidden'
              : undefined,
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
  shouldShow?: (anchor: HTMLElement) => boolean;
  children: ReactElement<HTMLAttributes<HTMLElement>>;
};

export function HoverCard({
  renderContent,
  shouldShow,
  children,
}: HoverCardProps) {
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
          if (!shouldShow || shouldShow(event.currentTarget)) {
            controller.enter(setActive, event.currentTarget);
          }
        },
        onMouseLeave: (event) => {
          onMouseLeave?.(event);
          controller.leave(setActive);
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
            onFocus={stopPropagation}
            onBlur={stopPropagation}
          >
            {renderContent()}
          </div>,
          controller.contentElement,
        )}
    </>
  );
}
