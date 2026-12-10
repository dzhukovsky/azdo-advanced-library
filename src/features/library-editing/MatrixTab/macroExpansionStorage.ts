import * as SDK from 'azure-devops-extension-sdk';
import { getExtensionDataManager } from '@/shared/api/extensionData';

const USER_SCOPE = { scopeType: 'User' };

const getKey = () =>
  `matrix-expand-variables-${SDK.getWebContext().project.id}`;

export const getMacroExpansion = async (): Promise<boolean> => {
  const dataManager = await getExtensionDataManager();
  const expanded = await dataManager.getValue<boolean>(getKey(), {
    ...USER_SCOPE,
    defaultValue: false,
  });

  return expanded ?? false;
};

export const saveMacroExpansion = async (expanded: boolean) => {
  const dataManager = await getExtensionDataManager();
  return dataManager.setValue(getKey(), expanded, USER_SCOPE);
};
