import { template as projectCode } from './project-code'
import { template as welcome } from './welcome'
import { template as projectWelcome } from './project-welcome'
import { template as domainOffer } from './domain-offer'
import { template as domainTransferRequest } from './domain-transfer-request'
import { template as projectMessage } from './project-message'
import { template as accountAlert } from './account-alert'
import { template as domainHealthAlert } from './domain-health-alert'
import type { ComponentType } from 'react'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'project-code': projectCode,
  welcome,
  'project-welcome': projectWelcome,
  'domain-offer': domainOffer,
  'domain-transfer-request': domainTransferRequest,
  'project-message': projectMessage,
  'account-alert': accountAlert,
  'domain-health-alert': domainHealthAlert,
  // Add templates here as they are created, e.g.:
  // 'welcome': welcomeTemplate,
}
