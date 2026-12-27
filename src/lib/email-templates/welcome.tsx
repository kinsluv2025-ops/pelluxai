import React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  name?: string
  dailyCredits?: number
  appUrl?: string
}

const features = [
  ['AI Chat', 'Ask anything, with Deep Thinking for harder questions.'],
  ['Image Studio', 'Create and edit pictures from a short description.'],
  ['Video Studio', 'Turn ideas into short videos.'],
  ['Projects', 'Build, preview and publish apps at pelluxai.app/p/your-name.'],
]

const WelcomeEmail = ({ name, dailyCredits = 15, appUrl = 'https://pelluxai.com' }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Welcome to Pellux AI — your {String(dailyCredits)} free daily credits are ready</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Pellux AI</Text>
        <Heading style={h1}>{name ? `Welcome, ${name}!` : 'Welcome to Pellux AI!'}</Heading>
        <Text style={text}>
          Your workspace is ready. You get <strong>{dailyCredits} free credits every day</strong> to
          chat, create images, make videos and build projects.
        </Text>
        <Section style={box}>
          {features.map(([title, body]) => (
            <Text key={title} style={item}>
              <strong>{title}</strong> — {body}
            </Text>
          ))}
        </Section>
        <Button href={`${appUrl}/chat`} style={button}>Open Pellux AI</Button>
        <Text style={footer}>Need more credits? See plans at {appUrl}/pricing</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: WelcomeEmail,
  subject: 'Welcome to Pellux AI',
  displayName: 'Welcome',
  previewData: { name: 'Jane', dailyCredits: 15, appUrl: 'https://pelluxai.com' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '28px 25px', maxWidth: '560px' }
const brand = { fontSize: '14px', fontWeight: 700, color: '#7c5cff', letterSpacing: '0.5px' }
const h1 = { fontSize: '24px', color: '#111111', margin: '8px 0 16px' }
const text = { fontSize: '15px', lineHeight: '24px', color: '#333333' }
const box = { backgroundColor: '#f5f3ff', borderRadius: '12px', padding: '8px 16px', margin: '16px 0' }
const item = { fontSize: '14px', lineHeight: '22px', color: '#333333', margin: '8px 0' }
const button = { backgroundColor: '#7c5cff', color: '#ffffff', padding: '12px 22px', borderRadius: '10px', fontSize: '15px', fontWeight: 600, textDecoration: 'none' }
const footer = { fontSize: '12px', color: '#888888', marginTop: '24px' }
