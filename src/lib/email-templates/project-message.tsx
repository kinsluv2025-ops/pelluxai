import * as React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  subject?: string
  message?: string
  appName?: string
}

/** Plain message sent by an app hosted on Pellux AI (welcome notes, receipts, alerts). */
const ProjectMessageEmail = ({ subject = 'A message for you', message = '', appName = 'our app' }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{subject}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>{subject}</Heading>
        {message.split(/\n{2,}/).map((p, i) => (
          <Text key={i} style={text}>{p}</Text>
        ))}
        <Text style={muted}>{`Sent by ${appName} on Pellux AI`}</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: ProjectMessageEmail,
  subject: (d: Record<string, any>) => String(d['subject'] ?? 'A message for you'),
  displayName: 'Project message',
  previewData: { subject: 'Your order is confirmed', message: 'Thanks for your order!\n\nWe will email you when it ships.', appName: 'My App' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' }
const container = { padding: '32px 24px', maxWidth: '520px' }
const h1 = { fontSize: '22px', color: '#0b0d12', margin: '0 0 16px' }
const text = { fontSize: '15px', color: '#333a45', lineHeight: '22px', whiteSpace: 'pre-wrap' as const }
const muted = { fontSize: '13px', color: '#7a8190', lineHeight: '20px' }
