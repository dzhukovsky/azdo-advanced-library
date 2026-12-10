import './MatrixCards.scss';

import { Button } from 'azure-devops-ui/Button';
import { copyToClipboard } from 'azure-devops-ui/Clipboard';
import { Icon, IconSize } from 'azure-devops-ui/Icon';
import { Observer } from 'azure-devops-ui/Observer';
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useState,
} from 'react';
import type {
  ObservableMatrixValue,
  ObservableMatrixVariable,
} from '@/features/variable-groups/models';
import { secretIconName } from '@/shared/components/SecretVariableType';
import type { VariableGroupName } from './MatrixTree';

export const MatrixGroupsContext = createContext<VariableGroupName[]>([]);

const CopyButton = ({
  ariaLabel,
  text,
}: {
  ariaLabel: string;
  text: string;
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <Button
      subtle
      className="matrix-card-copy"
      ariaLabel={copied ? 'Copied' : ariaLabel}
      iconProps={{
        iconName: copied ? 'CheckMark' : 'Copy',
        size: IconSize.medium,
      }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => copyToClipboard(text, () => setCopied(true))}
    />
  );
};

const CellValue = ({
  cell,
  variable,
}: {
  cell: ObservableMatrixValue;
  variable: ObservableMatrixVariable;
}) => (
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
        return <span className="matrix-card-muted">******</span>;
      }

      if (!value) {
        return <span className="matrix-card-muted">Empty</span>;
      }

      return <span className="matrix-card-value">{value}</span>;
    }}
  </Observer>
);

export const ComparisonCard = ({
  variable,
}: {
  variable: ObservableMatrixVariable;
}) => {
  const groupNames = useContext(MatrixGroupsContext);

  return (
    <div className="matrix-card">
      <Observer name={variable.name.name} isSecret={variable.name.isSecret}>
        {({ name, isSecret }: { name: string; isSecret: boolean | null }) => (
          <div className="matrix-card-line">
            <Icon iconName={secretIconName(isSecret)} size={IconSize.small} />
            <span className="matrix-card-title">{name}</span>
            {name && <CopyButton ariaLabel="Copy name" text={name} />}
          </div>
        )}
      </Observer>
      <div className="matrix-card-grid">
        {groupNames.map((group) => {
          const cell = variable.values[group.id];
          if (!cell) {
            return null;
          }
          return (
            <Fragment key={group.id}>
              <span className="matrix-card-muted">{group.name}</span>
              <CellValue cell={cell} variable={variable} />
            </Fragment>
          );
        })}
      </div>
    </div>
  );
};

export const ValueCard = ({
  groupName,
  cell,
  variable,
}: {
  groupName: string;
  cell: ObservableMatrixValue;
  variable: ObservableMatrixVariable;
}) => (
  <div className="matrix-card">
    <div className="matrix-card-line">
      <span className="matrix-card-muted">{groupName}</span>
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
        }) =>
          (!cell.isNew || present) &&
          !(isSecret ?? cell.isSecretInitial) &&
          value ? (
            <CopyButton ariaLabel="Copy value" text={value} />
          ) : null
        }
      </Observer>
    </div>
    <CellValue cell={cell} variable={variable} />
  </div>
);
