import * as SDK from 'azure-devops-extension-sdk';
import { getExtensionDataManager } from '@/shared/api/extensionData';
import type { MatrixView } from '../models';

const getViewsKey = () => `matrix-views-${SDK.getWebContext().project.id}`;

export const getMatrixViews = async (): Promise<MatrixView[]> => {
  const dataManager = await getExtensionDataManager();
  const views = await dataManager.getValue<MatrixView[]>(getViewsKey(), {
    defaultValue: [],
  });

  return views ?? [];
};

export const saveMatrixViews = async (
  views: MatrixView[],
): Promise<MatrixView[]> => {
  const dataManager = await getExtensionDataManager();
  return dataManager.setValue(getViewsKey(), views);
};
