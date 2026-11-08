import React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Text, Hr } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props { domain?: string; amount?: string; buyerName?: string; buyerEmail?: string; message?: string }

const Email = ({ domain, amount, buyerName, buyerEmail, message }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New offer for {domain || 'your domain'}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Pellux Domains</Text>
        <Heading style={h1}>New offer for {domain || 'your domain'}</Heading>
        <Text style={big}>{amount || ''}</Text>
        <Text style={text}><b>Buyer:</b> {buyerName || 'Unnamed buyer'}{buyerEmail ? ` (${buyerEmail})` : ''}</Text>
        <Hr style={hr} />
        <Text style={label}>Buyer's message</Text>
        <Text style={quote}>{message?.trim() || 'No message was included.'}</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `New offer for ${d['domain'] ?? 'your domain'}`,
  displayName: 'Domain offer received',
  previewData: { domain: 'example.com', amount: '$2,500', buyerName: 'Jane', buyerEmail: 'jane@example.com', message: 'Would you take $2,500?' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '28px 25px', maxWidth: '560px' }
const brand = { color: '#12644e', fontSize: '13px', fontWeight: 700, letterSpacing: '1px' }
const h1 = { color: '#18332e', fontSize: '22px', margin: '12px 0' }
const big = { color: '#12644e', fontSize: '28px', fontWeight: 700, margin: '8px 0 16px' }
const text = { color: '#18332e', fontSize: '14px' }
const label = { color: '#64756e', fontSize: '12px', textTransform: 'uppercase' as const }
const quote = { color: '#18332e', fontSize: '14px', whiteSpace: 'pre-wrap' as const, background: '#f4f7f5', padding: '14px', borderRadius: '6px' }
const hr = { borderColor: '#dce5df', margin: '20px 0' }
