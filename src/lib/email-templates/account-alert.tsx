import React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props { title?: string; body?: string; url?: string }

const AccountAlert = ({ title = 'Update from Pellux AI', body, url }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{title}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Pellux AI</Text>
        <Heading style={h1}>{title}</Heading>
        {body && <Text style={text}>{body}</Text>}
        {url && <Button href={url} style={button}>Open in Pellux AI</Button>}
        <Text style={footer}>You get this email because this alert is turned on in Settings → Notifications on pelluxai.com.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: AccountAlert,
  subject: (d: Record<string, any>) => String(d['title'] || 'Update from Pellux AI'),
  displayName: 'Account alert',
  previewData: { title: 'Project published', body: 'Luxmail is live.', url: 'https://pelluxai.com/projects' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '28px 25px', maxWidth: '560px' }
const brand = { fontSize: '14px', fontWeight: 700, color: '#7c5cff', letterSpacing: '0.5px' }
const h1 = { fontSize: '22px', color: '#111111', margin: '8px 0 16px' }
const text = { fontSize: '15px', lineHeight: '24px', color: '#333333' }
const button = { backgroundColor: '#7c5cff', color: '#ffffff', padding: '12px 22px', borderRadius: '10px', fontSize: '15px', fontWeight: 600, textDecoration: 'none' }
const footer = { fontSize: '12px', color: '#888888', marginTop: '24px' }
