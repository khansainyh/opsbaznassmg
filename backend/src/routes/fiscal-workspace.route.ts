import { Router } from 'express';
import {
  getWorkspaces,
  createWorkspace,
  updateWorkspace,
  syncWorkspaceTemplates,
  carryForwardBalances,
} from '../controllers/fiscal-workspace.controller';

const router = Router();

router.get('/', getWorkspaces);
router.post('/', createWorkspace);
router.patch('/:year', updateWorkspace);
router.post('/:year/sync-templates', syncWorkspaceTemplates);
router.post('/:year/carry-forward-balances', carryForwardBalances);

export default router;
