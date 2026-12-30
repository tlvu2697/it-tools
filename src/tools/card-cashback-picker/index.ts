import { CreditCard } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.card-cashback-picker.title'),
  path: '/card-cashback-picker',
  description: translate('tools.card-cashback-picker.description'),
  keywords: ['card', 'cashback', 'bank', 'fee', 'mcc', 'payment'],
  component: () => import('./card-cashback-picker.vue'),
  icon: CreditCard,
});
