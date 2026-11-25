import React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props { domain?: string; registrar?: string; contactName?: string; contactEmail?: string; contactPhone?: string; accountId?: string; requestId?: string; submittedAt?: string }

const Email = ({ domain, registrar, contactName, contactEmail, contactPhone, accountId, requestId, submittedAt }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New GetDomain transfer request for {domain || 'a domain'}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>GetDomain · Pellux AI</Text>
        <Heading style={heading}>New transfer request</Heading>
        <Text><b>Domain:</b> {domain || 'Not supplied'}</Text>
        <Text><b>Current registrar:</b> {registrar || 'Not supplied'}</Text>
        <Text><b>Contact name:</b> {contactName || 'Not supplied'}</Text>
        <Text><b>Contact email:</b> {contactEmail || 'Not supplied'}</Text>
        {contactPhone ? <Text><b>Contact phone:</b> {contactPhone}</Text> : null}
        <Text><b>Account ID:</b> {accountId}</Text>
        <Text><b>Request ID:</b> {requestId}</Text>
        <Text><b>Submitted:</b> {submittedAt}</Text>
        <Text>This request is saved in your GetDomain Admin inbox. No domain has been moved or charged.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (data: Record<string, unknown>) => `GetDomain transfer request: ${data['domain'] ?? 'new domain'}`,
  displayName: 'GetDomain transfer request received',
  previewData: { domain: 'example.com', registrar: 'Cloudflare', contactName: 'Jane', contactEmail: 'jane@example.com', accountId: 'account-reference', requestId: 'request-reference', submittedAt: '2026-11-25T06:25:00Z' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '28px 25px', maxWidth: '560px' }
const brand = { color: '#12644e', fontSize: '13px', fontWeight: 700 }
const heading = { color: '#18332e', fontSize: '22px', margin: '12px 0' }