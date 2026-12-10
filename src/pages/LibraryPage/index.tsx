import './index.scss';

import { ObservableValue } from 'azure-devops-ui/Core/Observable';
import { Dialog } from 'azure-devops-ui/Dialog';
import { Header, TitleSize } from 'azure-devops-ui/Header';
import { Page } from 'azure-devops-ui/Page';
import { Surface, SurfaceBackground } from 'azure-devops-ui/Surface';
import { Tab, TabBar } from 'azure-devops-ui/Tabs';
import { useCallback, useMemo, useState } from 'react';
import { HistoryDialog } from '@/features/history/components/HistoryDialog';
import { NewLibraryItemButton } from '@/features/library-editing/NewLibraryItemButton';
import { ManageViewsDialog } from '@/features/matrix-views/components/ManageViewsDialog';
import {
  PreviewChangesDialog,
  type PreviewChangesDialogOptions,
} from '@/features/preview-changes/components/PreviewChangesDialog';
import { useSecureFiles } from '@/features/secure-files/hooks/useSecureFiles';
import { useVariableGroups } from '@/features/variable-groups/hooks/useVariableGroups';
import { logoUrl } from '@/shared/assets/logo';
import { EmptyState } from '@/shared/components/EmptyState';
import { useNavigation } from '@/shared/hooks/useNavigation';
import { useFilter } from './useFilter';
import { useHeader } from './useHeader';
import { useTabs } from './useTabs';

export const LibraryPage = () => {
  const { queryParams, isLoading, setQueryParams } = useNavigation({
    tab: 'home',
    filter: '',
  });

  const previewDialogOptions = useMemo(
    () =>
      new ObservableValue<PreviewChangesDialogOptions | undefined>(undefined),
    [],
  );

  const [tabContainerKey, setTabContainerKey] = useState<number>(0);
  const [isManageViewsOpen, setIsManageViewsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [pendingTab, setPendingTab] = useState<string>();
  const [hideEqualValues, setHideEqualValues] = useState(false);
  const [allFoldersExpanded, setAllFoldersExpanded] = useState(false);

  const isMatrixTab = (queryParams.tab || 'home').toLowerCase() !== 'home';

  // Switching tabs or reloading the container mounts a matrix whose folders
  // start collapsed, so the toggle must stop claiming they are expanded.
  const foldersScope = `${queryParams.tab}|${tabContainerKey}`;
  const [expandedScope, setExpandedScope] = useState(foldersScope);
  if (expandedScope !== foldersScope) {
    setExpandedScope(foldersScope);
    setAllFoldersExpanded(false);
  }

  // With no variable groups and no secure files there is nothing to show — any
  // matrix views only point at groups that no longer exist, so they'd render
  // empty too. Greet this like an Azure DevOps first-run surface: a single
  // full-page zero-data with no tab bar. Tabs return once real data exists.
  // Both are prefetched during init (App.tsx), so this is decided on the first
  // render. isSuccess (not just !isLoading) keeps a failed load out of the
  // zero-data path — that falls through to the tab with its error message.
  const groups = useVariableGroups();
  const files = useSecureFiles();
  const nothingYet =
    groups.isSuccess &&
    files.isSuccess &&
    groups.data.length === 0 &&
    files.data.length === 0;

  const openManageViews = useCallback(() => setIsManageViewsOpen(true), []);
  const openHistory = useCallback(() => setIsHistoryOpen(true), []);

  const filter = useFilter(queryParams.filter, setQueryParams);
  const {
    headerCommands,
    renderTabBarCommands,
    registerTabModel,
    hasChanges,
    discardChanges,
  } = useHeader(
    filter,
    setTabContainerKey,
    previewDialogOptions,
    openManageViews,
    openHistory,
    isMatrixTab
      ? {
          hideEqualValues,
          setHideEqualValues,
          allFoldersExpanded,
          setAllFoldersExpanded,
        }
      : undefined,
  );
  const { currentTab, tabs } = useTabs(
    queryParams.tab,
    setQueryParams,
    filter,
    registerTabModel,
    hideEqualValues,
  );

  const onSelectedTabChanged = useCallback(
    (tab: string) => {
      if (tab === queryParams.tab) {
        return;
      }

      if (hasChanges) {
        // Leaving the tab unmounts its model, so confirm before losing edits.
        setPendingTab(tab);
        return;
      }

      setQueryParams({ tab });
    },
    [hasChanges, queryParams.tab, setQueryParams],
  );

  if (isLoading) {
    return <div></div>;
  }

  if (nothingYet) {
    return (
      <Surface background={SurfaceBackground.neutral}>
        <Page className="height-100vh flex-grow">
          <EmptyState
            fullPage
            imagePath={logoUrl}
            primaryText="No variable groups or secure files yet"
            secondaryText="Store and share variables and secure files across your pipelines, edit and compare them in one place."
            renderAction={() => <NewLibraryItemButton />}
          />
        </Page>
      </Surface>
    );
  }

  return (
    <>
      <Surface background={SurfaceBackground.neutral}>
        <Page className="height-100vh flex-grow">
          <Header
            title="Advanced Library"
            titleSize={TitleSize.Large}
            commandBarItems={headerCommands}
          />
          <TabBar
            selectedTabId={queryParams.tab}
            onSelectedTabChanged={onSelectedTabChanged}
            renderAdditionalContent={renderTabBarCommands}
            disableSticky={false}
          >
            {tabs.map((tab) => (
              <Tab key={tab.id} id={tab.id} name={tab.name} />
            ))}
          </TabBar>
          <div key={tabContainerKey} className="page-content page-content-top">
            {currentTab?.render()}
          </div>
        </Page>
      </Surface>
      <PreviewChangesDialog options={previewDialogOptions} />
      {isManageViewsOpen && (
        <ManageViewsDialog onDismiss={() => setIsManageViewsOpen(false)} />
      )}
      {isHistoryOpen && (
        <HistoryDialog onDismiss={() => setIsHistoryOpen(false)} />
      )}
      {pendingTab !== undefined && (
        <Dialog
          titleProps={{ text: 'Discard changes?' }}
          onDismiss={() => setPendingTab(undefined)}
          footerButtonProps={[
            { text: 'Cancel', onClick: () => setPendingTab(undefined) },
            {
              text: 'Discard and switch',
              danger: true,
              onClick: () => {
                const tab = pendingTab;
                setPendingTab(undefined);
                discardChanges();
                setQueryParams({ tab });
              },
            },
          ]}
        >
          You have unsaved changes. Switching tabs will discard them.
        </Dialog>
      )}
    </>
  );
};
