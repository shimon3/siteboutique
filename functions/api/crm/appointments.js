import {handleCrmCollection} from '../../_crm_api.mjs';
export const onRequest = ({request,env}) => handleCrmCollection(request,env,'appointments');
