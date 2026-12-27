import React from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Calculator,
  ClipboardList,
  History,
  Image as ImageIcon,
  MessageSquare,
  Package,
  Palette,
  RotateCcw,
  Settings,
  ShoppingCart,
  Store,
  UserCog,
} from 'lucide-react';
import type { ShortcutId } from '../shared/shortcutsConfig.ts';

export const ShortcutIcon: React.FC<{ id: ShortcutId; className?: string }> = ({
  id,
  className = 'h-5 w-5',
}) => {
  switch (id) {
    case 'warehouse':
      return <Boxes className={className} />;
    case 'orders':
      return <ClipboardList className={className} />;
    case 'cart':
      return <ShoppingCart className={className} />;
    case 'returns_cancelled':
      return <RotateCcw className={className} />;
    case 'customers_messages':
      return <MessageSquare className={className} />;
    case 'catalog':
      return <Store className={className} />;
    case 'profit_calculator':
      return <Calculator className={className} />;
    case 'reports':
      return <BarChart3 className={className} />;
    case 'employees':
      return <UserCog className={className} />;
    case 'settings':
      return <Settings className={className} />;
    case 'notifications':
      return <Bell className={className} />;
    case 'logs':
      return <History className={className} />;
    case 'story_designer':
      return <Palette className={className} />;
    case 'share_available':
      return <ImageIcon className={className} />;
    default:
      return <Package className={className} />;
  }
};
