import { afterEach, describe, expect, jest, mock, test } from 'bun:test';
import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { HoverCard, HoverCardProvider } from '.';

const containers: HTMLElement[] = [];

const render = (element: React.ReactElement) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  act(() => {
    ReactDOM.render(
      <HoverCardProvider>{element}</HoverCardProvider>,
      container,
    );
  });
  return container;
};

const anchors = (container: HTMLElement) => [
  ...container.querySelectorAll('input'),
];

const card = () => document.querySelector('.hover-card-surface:not([hidden])');

const surface = () => {
  const element = document.querySelector('.hover-card-surface');
  if (!element) {
    throw new Error('surface not rendered');
  }
  return element;
};

const hover = (anchor: HTMLElement) => {
  act(() => {
    Simulate.mouseEnter(anchor);
    jest.advanceTimersByTime(500);
  });
};

const twoCells = () =>
  render(
    <>
      <HoverCard renderContent={() => 'first'}>
        <input />
      </HoverCard>
      <HoverCard renderContent={() => 'second'}>
        <input />
      </HoverCard>
    </>,
  );

afterEach(() => {
  for (const container of containers.splice(0)) {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
  }
  jest.useRealTimers();
});

describe('HoverCard', () => {
  test('appears only after the hover delay', () => {
    jest.useFakeTimers();
    const [anchor] = anchors(twoCells());

    act(() => {
      Simulate.mouseEnter(anchor);
      jest.advanceTimersByTime(499);
    });
    expect(card()).toBeNull();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(card()?.textContent).toBe('first');
    expect(card()?.getAttribute('role')).toBe('tooltip');
  });

  test('leaving before the delay never shows the card', () => {
    jest.useFakeTimers();
    const [anchor] = anchors(twoCells());

    act(() => {
      Simulate.mouseEnter(anchor);
      jest.advanceTimersByTime(300);
      Simulate.mouseLeave(anchor);
      jest.advanceTimersByTime(500);
    });

    expect(card()).toBeNull();
  });

  test.each([
    ['mouse leave', (anchor: HTMLElement) => Simulate.mouseLeave(anchor)],
    ['mouse down', (anchor: HTMLElement) => Simulate.mouseDown(anchor)],
    [
      'Escape',
      () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      },
    ],
  ])('closes on %s', (_, close) => {
    jest.useFakeTimers();
    const [anchor] = anchors(twoCells());
    hover(anchor);
    expect(card()).not.toBeNull();

    act(() => {
      close(anchor);
      jest.advanceTimersByTime(150);
    });

    expect(card()).toBeNull();
  });

  test('moving to another anchor fades the card out, then shows the new one on the same surface', () => {
    jest.useFakeTimers();
    const [first, second] = anchors(twoCells());
    hover(first);
    const opened = card();
    const firstCard = opened?.querySelector('.hover-card');
    expect(firstCard).not.toBeNull();

    act(() => {
      Simulate.mouseLeave(first);
      Simulate.mouseEnter(second);
      jest.advanceTimersByTime(149);
    });
    expect(card()?.classList.contains('leaving')).toBe(true);
    expect(card()?.textContent).toBe('first');

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(card()).toBe(opened);
    expect(card()?.classList.contains('leaving')).toBe(false);
    expect(card()?.textContent).toBe('second');
    expect(card()?.querySelector('.hover-card')).not.toBe(firstCard);
  });

  test('returning to the anchor while the card fades out keeps it', () => {
    jest.useFakeTimers();
    const [first, second] = anchors(twoCells());
    hover(first);

    act(() => {
      Simulate.mouseLeave(first);
      Simulate.mouseEnter(second);
      jest.advanceTimersByTime(100);
      Simulate.mouseLeave(second);
      Simulate.mouseEnter(first);
      jest.advanceTimersByTime(1000);
    });

    expect(card()?.classList.contains('leaving')).toBe(false);
    expect(card()?.textContent).toBe('first');
  });

  test('stays open while the pointer crosses from the anchor into the card', () => {
    jest.useFakeTimers();
    const [anchor] = anchors(twoCells());
    hover(anchor);

    act(() => {
      Simulate.mouseLeave(anchor);
      jest.advanceTimersByTime(100);
      surface().dispatchEvent(new MouseEvent('mouseenter'));
      jest.advanceTimersByTime(1000);
    });
    expect(card()).not.toBeNull();

    act(() => {
      surface().dispatchEvent(new MouseEvent('mouseleave'));
      jest.advanceTimersByTime(149);
    });
    expect(card()).not.toBeNull();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(card()).toBeNull();
  });

  test('moving from the card onto another anchor switches to its card', () => {
    jest.useFakeTimers();
    const [first, second] = anchors(twoCells());
    hover(first);

    act(() => {
      Simulate.mouseLeave(first);
      surface().dispatchEvent(new MouseEvent('mouseenter'));
      Simulate.mouseEnter(second);
      surface().dispatchEvent(
        new MouseEvent('mouseleave', { relatedTarget: second }),
      );
      jest.advanceTimersByTime(150);
    });

    expect(card()?.classList.contains('leaving')).toBe(false);
    expect(card()?.textContent).toBe('second');
  });

  test('moving from the card back onto its anchor keeps it open', () => {
    jest.useFakeTimers();
    const [first] = anchors(twoCells());
    hover(first);

    act(() => {
      Simulate.mouseLeave(first);
      surface().dispatchEvent(new MouseEvent('mouseenter'));
      Simulate.mouseEnter(first);
      surface().dispatchEvent(
        new MouseEvent('mouseleave', { relatedTarget: first }),
      );
      jest.advanceTimersByTime(1000);
    });

    expect(card()?.classList.contains('leaving')).toBe(false);
    expect(card()?.textContent).toBe('first');
  });

  test('moving from the card across another anchor and away closes it', () => {
    jest.useFakeTimers();
    const [first, second] = anchors(twoCells());
    hover(first);

    act(() => {
      Simulate.mouseLeave(first);
      surface().dispatchEvent(new MouseEvent('mouseenter'));
      Simulate.mouseEnter(second);
      surface().dispatchEvent(
        new MouseEvent('mouseleave', { relatedTarget: second }),
      );
      jest.advanceTimersByTime(50);
      Simulate.mouseLeave(second);
      jest.advanceTimersByTime(100);
    });

    expect(card()).toBeNull();
  });

  describe('with shouldShow', () => {
    const cells = (shouldShow: (anchor: HTMLElement) => boolean) =>
      anchors(
        render(
          <>
            <HoverCard renderContent={() => 'first'}>
              <input />
            </HoverCard>
            <HoverCard renderContent={() => 'second'} shouldShow={shouldShow}>
              <input />
            </HoverCard>
          </>,
        ),
      );

    test('asks with the anchor and opens when it agrees', () => {
      jest.useFakeTimers();
      const shouldShow = mock(() => true);
      const [, second] = cells(shouldShow);

      hover(second);

      expect(shouldShow).toHaveBeenCalledWith(second);
      expect(card()?.textContent).toBe('second');
    });

    test('never opens when it refuses', () => {
      jest.useFakeTimers();
      const [, second] = cells(() => false);

      hover(second);

      expect(card()).toBeNull();
    });

    test('moving onto a refusing anchor closes the open card', () => {
      jest.useFakeTimers();
      const [first, second] = cells(() => false);
      hover(first);

      act(() => {
        Simulate.mouseLeave(first);
        Simulate.mouseEnter(second);
        jest.advanceTimersByTime(1000);
      });

      expect(card()).toBeNull();
    });
  });

  describe('after a click inside the card', () => {
    const pin = () => {
      jest.useFakeTimers();
      const [first, second] = anchors(twoCells());
      hover(first);
      act(() => {
        Simulate.mouseLeave(first);
        surface().dispatchEvent(new MouseEvent('mouseenter'));
        surface()
          .querySelector('.hover-card')
          ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
      return { first, second };
    };

    test('stays open when the pointer leaves', () => {
      pin();

      act(() => {
        surface().dispatchEvent(
          new MouseEvent('mouseleave', { relatedTarget: document.body }),
        );
        jest.advanceTimersByTime(1000);
      });

      expect(card()?.classList.contains('leaving')).toBe(false);
      expect(card()?.textContent).toBe('first');
    });

    test('ignores hovering other anchors', () => {
      const { second } = pin();

      act(() => {
        surface().dispatchEvent(
          new MouseEvent('mouseleave', { relatedTarget: second }),
        );
        Simulate.mouseEnter(second);
        jest.advanceTimersByTime(1000);
      });

      expect(card()?.textContent).toBe('first');
    });

    test('closes on a click outside', () => {
      pin();

      act(() => {
        document.body.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true }),
        );
      });

      expect(card()).toBeNull();
    });

    test('hovering works again once it closed', () => {
      const { second } = pin();
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      hover(second);

      expect(card()?.textContent).toBe('second');
    });
  });

  describe('wheel over the card', () => {
    const scrollable = (scrollTop: number) => {
      const container = render(
        <div style={{ overflowY: 'auto' }}>
          <HoverCard renderContent={() => 'first'}>
            <input />
          </HoverCard>
        </div>,
      );
      const scroller = container.querySelector('div') as HTMLElement;
      Object.defineProperties(scroller, {
        scrollTop: { value: scrollTop },
        scrollHeight: { value: 1000 },
        clientHeight: { value: 200 },
      });
      scroller.scrollBy = mock() as never;
      const [anchor] = anchors(container);
      hover(anchor);
      return scroller;
    };

    const wheel = (init: WheelEventInit) => {
      const event = new WheelEvent('wheel', { cancelable: true, ...init });
      surface().dispatchEvent(event);
      return event;
    };

    test('scrolls the container of the anchor instead of the page', () => {
      jest.useFakeTimers();
      const scroller = scrollable(0);

      const event = wheel({ deltaY: 120 });

      expect(scroller.scrollBy).toHaveBeenCalledWith({ left: 0, top: 120 });
      expect(event.defaultPrevented).toBe(true);
    });

    test('converts line deltas to pixels', () => {
      jest.useFakeTimers();
      const scroller = scrollable(0);

      wheel({ deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE });

      expect(scroller.scrollBy).toHaveBeenCalledWith({ left: 0, top: 48 });
    });

    test('leaves the event alone when the container cannot scroll further', () => {
      jest.useFakeTimers();
      const scroller = scrollable(800);

      const event = wheel({ deltaY: 120 });

      expect(scroller.scrollBy).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });
  });

  test('clicks inside the card reach its own buttons but not the host', () => {
    jest.useFakeTimers();
    const onHostClick = mock();
    const onHostMouseDown = mock();
    const onCardClick = mock();
    const container = render(
      // biome-ignore lint/a11y/noStaticElementInteractions: test host that records bubbled events
      // biome-ignore lint/a11y/useKeyWithClickEvents: test host that records bubbled events
      <div onClick={onHostClick} onMouseDown={onHostMouseDown}>
        <HoverCard
          renderContent={() => (
            <button type="button" onClick={onCardClick}>
              details
            </button>
          )}
        >
          <input />
        </HoverCard>
      </div>,
    );
    const [anchor] = anchors(container);
    hover(anchor);
    const content = card()?.querySelector('button');
    if (!content) {
      throw new Error('card not shown');
    }

    act(() => {
      content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      content.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onHostMouseDown).not.toHaveBeenCalled();
    expect(onHostClick).not.toHaveBeenCalled();
    expect(onCardClick).toHaveBeenCalledTimes(1);
    expect(card()).not.toBeNull();
  });

  test('focus inside the card does not reach the host', () => {
    jest.useFakeTimers();
    const onHostFocus = mock();
    const onHostBlur = mock();
    const container = render(
      // biome-ignore lint/a11y/noStaticElementInteractions: test host that records bubbled events
      <div onFocus={onHostFocus} onBlur={onHostBlur}>
        <HoverCard renderContent={() => <button type="button">details</button>}>
          <span />
        </HoverCard>
      </div>,
    );
    const anchor = container.querySelector('span');
    if (!anchor) {
      throw new Error('anchor not rendered');
    }
    hover(anchor);
    const content = card()?.querySelector('button');
    if (!content) {
      throw new Error('card not shown');
    }

    act(() => {
      content.focus();
      content.blur();
    });

    expect(onHostFocus).not.toHaveBeenCalled();
    expect(onHostBlur).not.toHaveBeenCalled();
  });

  test('closes when the anchor that owns it unmounts', () => {
    jest.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    containers.push(container);
    const renderCells = (count: number) =>
      act(() => {
        ReactDOM.render(
          <HoverCardProvider>
            {['first', 'second'].slice(0, count).map((text) => (
              <HoverCard key={text} renderContent={() => text}>
                <input />
              </HoverCard>
            ))}
          </HoverCardProvider>,
          container,
        );
      });
    renderCells(2);
    hover(anchors(container)[1]);
    expect(card()?.textContent).toBe('second');

    renderCells(1);

    expect(card()).toBeNull();
  });

  test('keeps the mouse handlers the child already had', () => {
    jest.useFakeTimers();
    const onMouseEnter = mock();
    const onMouseLeave = mock();
    const onMouseDown = mock();
    const [anchor] = anchors(
      render(
        <HoverCard renderContent={() => 'details'}>
          <input
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            onMouseDown={onMouseDown}
          />
        </HoverCard>,
      ),
    );

    hover(anchor);
    act(() => {
      Simulate.mouseDown(anchor);
      Simulate.mouseLeave(anchor);
    });

    expect(onMouseEnter).toHaveBeenCalledTimes(1);
    expect(onMouseDown).toHaveBeenCalledTimes(1);
    expect(onMouseLeave).toHaveBeenCalledTimes(1);
  });
});
