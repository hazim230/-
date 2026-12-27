export type MessagingChannel = 'instagram' | 'whatsapp';
export type ConversationStatus = 'open' | 'pending_order' | 'completed' | 'archived';
export type MessageDirection = 'inbound' | 'outbound';
export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'file' | 'unsupported';
export type MessageDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface MessageAttachment {
  id: string;
  mediaAssetId: string | null;
  remoteUrl: string | null;
  mimeType: string;
  fileName: string;
  type: MessageType;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  externalMessageId: string | null;
  clientSendId: string | null;
  channel: MessagingChannel;
  direction: MessageDirection;
  messageType: MessageType;
  body: string;
  attachments: MessageAttachment[];
  status: MessageDeliveryStatus;
  errorMessage: string | null;
  sentByUserId: number | null;
  sentByName: string;
  createdAt: string;
}

export interface ConversationNote {
  id: string;
  conversationId: string;
  content: string;
  createdByUserId: number | null;
  createdByName: string;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  channel: MessagingChannel;
  externalConversationId: string;
  customerExternalId: string;
  customerName: string;
  customerUsername: string;
  customerPhone: string;
  customerAvatarUrl: string | null;
  status: ConversationStatus;
  assignedUserId: number | null;
  assignedUserName: string;
  activeOrderId: string | null;
  activeOrderNumber: string | null;
  activeOrderStatus: string | null;
  lastMessageText: string;
  lastMessageAt: string;
  lastInboundAt: string | null;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  createdAt: string;
  updatedAt: string;
  // Computed client/server helper for Meta 24-hour messaging window
  windowOpen: boolean;
  windowExpiresAt: string | null;
}

export interface QuickReply {
  id: string;
  title: string;
  category: string;
  body: string;
  sortOrder: number;
  createdByName: string;
  updatedAt: string;
}

export interface MetaErrorLog {
  id: number;
  channel: string;
  context: string;
  message: string;
  createdAt: string;
}

export interface MetaRequirementItem {
  key: string;
  label: string;
  description: string;
  required: boolean;
  configured: boolean;
}

export interface InstagramOAuthPageChoice {
  pageId: string;
  pageName: string;
  igAccountId: string;
  igUsername: string;
  igName: string;
  igAvatarUrl: string | null;
}

export interface MetaConnectionStatus {
  instagramConnected: boolean;
  instagramConnectionSource: 'none' | 'oauth' | 'env';
  instagramAccountId: string;
  instagramHandle: string;
  instagramAvatarUrl: string | null;
  instagramPageId: string;
  instagramPageName: string;
  instagramTokenExpiresAt: string | null;
  instagramWebhookSubscribed: boolean;
  instagramConnectedByName: string;
  instagramConnectedAt: string | null;
  whatsappConnected: boolean;
  whatsappPhoneNumberId: string;
  whatsappDisplayPhone: string;
  oauthConfigured: boolean;
  oauthAppIdConfigured: boolean;
  oauthRedirectUri: string;
  appUrlConfigured: boolean;
  webhookConfigured: boolean;
  webhookVerifyConfigured: boolean;
  appSecretConfigured: boolean;
  graphApiVersion: string;
  webhookCallbackUrl: string;
  lastWebhookAt: string | null;
  lastTestAt: string | null;
  lastTestResult: string | null;
  missingRequirements: MetaRequirementItem[];
  pendingPageChoices: InstagramOAuthPageChoice[];
}
