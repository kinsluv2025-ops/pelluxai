import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  name?: string
  appName?: string
  appUrl?: string
}

const ProjectWelcomeEmail = ({ name, appName = 'our app', appUrl }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Welcome to ${appName} — your account is ready`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>{name ? `Welcome, ${name}!` : `Welcome to ${appName}!`}</Heading>
        <Text style={text}>
          {`Thanks for joining ${appName}. Your account is ready and you're signed in.`}
        </Text>
        {appUrl ? <Button href={appUrl} style={button}>{`Open ${appName}`}</Button> : null}
        <Text style={muted}>If you didn't create this account, you can ignore this email.</Text>
        <Text style={muted}>Sent by Pellux AI</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: ProjectWelcomeEmail,
  subject: (d: Record<string, any>) => `Welcome to ${d['appName'] ?? 'our app'}`,
  displayName: 'Project welcome',
  previewData: { name: 'Jane', appName: 'My App', appUrl: 'https://pelluxai.com/p/my-app' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' }
const container = { padding: '32px 24px', maxWidth: '480px' }
const h1 = { fontSize: '22px', color: '#0b0d12', margin: '0 0 16px' }
const text = { fontSize: '15px', color: '#333a45', lineHeight: '22px' }
const button = { backgroundColor: '#7c5cff', color: '#ffffff', padding: '12px 22px', borderRadius: '10px', fontSize: '15px', fontWeight: 600, textDecoration: 'none', margin: '12px 0' }
const muted = { fontSize: '13px', color: '#7a8190', lineHeight: '20px' }
