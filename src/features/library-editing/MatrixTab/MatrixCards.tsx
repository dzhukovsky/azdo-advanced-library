import 'azure-devops-ui/Components/TooltipEx/Tooltip.css';
import './MatrixCards.scss';

import {
  BracesVariableFilled,
  BracesVariableRegular,
} from '@fluentui/react-icons/svg/braces-variable';
import { bundleIcon } from '@fluentui/react-icons/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'azure-devops-ui/Button';
import { Callout } from 'azure-devops-ui/Callout';
import {
  type IReadonlyObservableArray,
  ObservableArray,
} from 'azure-devops-ui/Core/Observable';
import { Icon, IconSize } from 'azure-devops-ui/Icon';
import { Observer } from 'azure-devops-ui/Observer';
import { Location } from 'azure-devops-ui/Utilities/Position';
import {
  createContext,
  Fragment,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from 'react';
import type {
  GroupId,
  ObservableMatrixValue,
  ObservableMatrixVariable,
} from '@/features/variable-groups/models';
import { secretIconName } from '@/shared/components/SecretVariableType';
import {
  createGroupResolver,
  expandMacros,
  hasMacros,
  type MacroSegment,
  markMacros,
  SECRET_MASK,
} from './expandMacros';
import type { VariableGroupName } from './MatrixTree';
import { getMacroExpansion, saveMacroExpansion } from './macroExpansionStorage';

const MatrixCardContext = createContext<{
  groups: VariableGroupName[];
  variables: IReadonlyObservableArray<ObservableMatrixVariable>;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
}>({
  groups: [],
  variables: new ObservableArray(),
  expanded: false,
  setExpanded: () => {},
});

const macroExpansionKey = ['matrix-expand-variables'];

export const MatrixCardProvider = ({
  groups,
  variables,
  children,
}: {
  groups: VariableGroupName[];
  variables: IReadonlyObservableArray<ObservableMatrixVariable>;
  children: ReactNode;
}) => {
  const queryClient = useQueryClient();
  const { data: expanded = false } = useQuery({
    queryKey: macroExpansionKey,
    queryFn: getMacroExpansion,
  });
  const { mutate: setExpanded } = useMutation({
    mutationFn: saveMacroExpansion,
    onMutate: async (next: boolean) => {
      await queryClient.cancelQueries({ queryKey: macroExpansionKey });
      queryClient.setQueryData(macroExpansionKey, next);
    },
    onError: (_error, next) => {
      queryClient.setQueryData(macroExpansionKey, !next);
    },
  });
  const value = useMemo(
    () => ({ groups, variables, expanded, setExpanded }),
    [groups, variables, expanded, setExpanded],
  );

  return (
    <MatrixCardContext.Provider value={value}>
      {children}
    </MatrixCardContext.Provider>
  );
};

const ExpandIcon = bundleIcon(BracesVariableFilled, BracesVariableRegular);

export const showsMacros = (
  variable: ObservableMatrixVariable,
  cell: ObservableMatrixValue,
) =>
  !(cell.isNew && !cell.present.value) &&
  !(variable.name.isSecret.value ?? cell.isSecretInitial) &&
  hasMacros(cell.value.value);

const ExpandToggle = () => {
  const { expanded, setExpanded } = useContext(MatrixCardContext);

  return (
    <Button
      subtle
      className="matrix-card-toggle"
      ariaLabel="Expand variables"
      ariaPressed={expanded}
      iconProps={{
        render: (className) => (
          <ExpandIcon className={className} filled={expanded} />
        ),
      }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => setExpanded(!expanded)}
    />
  );
};

const MacroSegmentView = ({
  segment,
  depth,
}: {
  segment: MacroSegment;
  depth: number;
}) => {
  if (segment.type === 'text') {
    return <>{segment.text}</>;
  }

  if (segment.status === 'expanded') {
    return (
      <span
        className={`matrix-macro-pill matrix-macro-depth-${depth % 3}`}
        data-reference={segment.raw}
      >
        <MacroSegments segments={segment.segments} depth={depth + 1} />
      </span>
    );
  }

  if (segment.status === 'cycle') {
    return (
      <span
        className="matrix-macro-cycle"
        data-reference={`Circular reference: ${segment.raw}`}
      >
        {segment.raw}
      </span>
    );
  }

  return (
    <span
      className={`matrix-macro-pill matrix-macro-depth-${depth % 3}`}
      data-reference={`Not defined in this group: ${segment.raw}`}
    >
      {segment.raw}
    </span>
  );
};

const MacroSegments = ({
  segments,
  depth,
}: {
  segments: MacroSegment[];
  depth: number;
}) => (
  <>
    {segments.map((segment, index) => (
      <MacroSegmentView
        // biome-ignore lint/suspicious/noArrayIndexKey: segments are derived from the value and never reordered
        key={index}
        segment={segment}
        depth={depth}
      />
    ))}
  </>
);

const ExpandedValue = ({ segments }: { segments: MacroSegment[] }) => {
  const [hovered, setHovered] = useState<{
    reference: HTMLElement;
    id: number;
  }>();

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithMouseEvents: the reference tooltip is a pointer-only hint inside a pointer-only hover card
    <span
      className="matrix-card-value with-macros"
      onMouseOver={(event) => {
        const reference = (event.target as Element).closest<HTMLElement>(
          '[data-reference]',
        );
        if (reference !== (hovered?.reference ?? null)) {
          setHovered(
            reference ? { reference, id: (hovered?.id ?? 0) + 1 } : undefined,
          );
        }
      }}
      onMouseLeave={() => setHovered(undefined)}
    >
      <MacroSegments segments={segments} depth={0} />
      {hovered && (
        <Callout
          key={hovered.id}
          anchorElement={hovered.reference}
          anchorOrigin={{ horizontal: Location.center, vertical: Location.end }}
          anchorOffset={{ horizontal: 0, vertical: 6 }}
          calloutOrigin={{
            horizontal: Location.center,
            vertical: Location.start,
          }}
          className="bolt-tooltip matrix-macro-tooltip"
          portalProps={{ className: 'bolt-tooltip-portal' }}
          role="tooltip"
        >
          <div className="bolt-tooltip-content body-m">
            {hovered.reference.dataset.reference}
          </div>
        </Callout>
      )}
    </span>
  );
};

const CellValue = ({
  cell,
  variable,
  groupId,
}: {
  cell: ObservableMatrixValue;
  variable: ObservableMatrixVariable;
  groupId: GroupId;
}) => {
  const { variables, expanded } = useContext(MatrixCardContext);

  return (
    <Observer
      value={cell.value}
      present={cell.present}
      isSecret={variable.name.isSecret}
    >
      {({
        value,
        present,
        isSecret,
      }: {
        value: string;
        present: boolean;
        isSecret: boolean | null;
      }) => {
        if (cell.isNew && !present) {
          return <span className="matrix-card-null">NULL</span>;
        }

        if (isSecret ?? cell.isSecretInitial) {
          return <span className="matrix-card-muted">{SECRET_MASK}</span>;
        }

        if (!value) {
          return <span className="matrix-card-muted">Empty</span>;
        }

        if (!hasMacros(value)) {
          return <span className="matrix-card-value">{value}</span>;
        }

        if (!expanded) {
          return (
            <span className="matrix-card-value with-macros">
              <MacroSegments segments={markMacros(value)} depth={0} />
            </span>
          );
        }

        return (
          <ExpandedValue
            segments={expandMacros(
              value,
              createGroupResolver(variables.value, groupId),
              variable.name.name.value,
            )}
          />
        );
      }}
    </Observer>
  );
};

export const ComparisonCard = ({
  variable,
}: {
  variable: ObservableMatrixVariable;
}) => {
  const { groups } = useContext(MatrixCardContext);
  const expandable = groups.some((group) => {
    const cell = variable.values[group.id];
    return !!cell && showsMacros(variable, cell);
  });

  return (
    <div className="matrix-card">
      <Observer name={variable.name.name} isSecret={variable.name.isSecret}>
        {({ name, isSecret }: { name: string; isSecret: boolean | null }) => (
          <div className="matrix-card-line">
            <Icon iconName={secretIconName(isSecret)} size={IconSize.small} />
            <span className="matrix-card-title">{name}</span>
            {expandable && <ExpandToggle />}
          </div>
        )}
      </Observer>
      <div className="matrix-card-grid">
        {groups.map((group) => {
          const cell = variable.values[group.id];
          if (!cell) {
            return null;
          }
          return (
            <Fragment key={group.id}>
              <span className="matrix-card-muted">{group.name}</span>
              <CellValue cell={cell} variable={variable} groupId={group.id} />
            </Fragment>
          );
        })}
      </div>
    </div>
  );
};

export const ValueCard = ({
  groupName,
  groupId,
  variable,
}: {
  groupName: string;
  groupId: GroupId;
  variable: ObservableMatrixVariable;
}) => {
  const cell = variable.values[groupId];
  if (!cell) {
    return null;
  }

  return (
    <div className="matrix-card">
      <div className="matrix-card-line">
        <span className="matrix-card-title">{groupName}</span>
        {showsMacros(variable, cell) && <ExpandToggle />}
      </div>
      <CellValue cell={cell} variable={variable} groupId={groupId} />
    </div>
  );
};
