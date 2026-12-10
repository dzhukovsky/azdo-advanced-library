import {
  CommonServiceIds,
  type IExtensionDataService,
} from 'azure-devops-extension-api';
import * as SDK from 'azure-devops-extension-sdk';

export const getExtensionDataManager = async () => {
  await SDK.ready();

  const dataService = await SDK.getService<IExtensionDataService>(
    CommonServiceIds.ExtensionDataService,
  );
  const accessToken = await SDK.getAccessToken();

  return dataService.getExtensionDataManager(
    SDK.getExtensionContext().id,
    accessToken,
  );
};
