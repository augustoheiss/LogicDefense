import React from 'react'
import type { CVBasics } from '../../types/cv'
import { IconMail, IconPhone, IconMapPin, IconGlobe, renderNetworkIcon } from './MonoIcons'

interface BlockContactsProps {
  basics: CVBasics
  layoutStyle?: 'list' | 'row' | 'top_bar'
}

export const BlockContacts: React.FC<BlockContactsProps> = ({ basics, layoutStyle = 'list' }) => {
  const locationStr = basics.location
    ? [basics.location.city, basics.location.region, basics.location.countryCode].filter(Boolean).join(', ')
    : ''

  if (layoutStyle === 'top_bar') {
    return (
      <div className="cv-hero-top-bar cv-top-contact-bar">
        {basics.email && (
          <span><IconMail size={11} /> {basics.email}</span>
        )}
        {basics.phone && (
          <span><IconPhone size={11} /> {basics.phone}</span>
        )}
        {locationStr && (
          <span><IconMapPin size={11} /> {locationStr}</span>
        )}
        {basics.url && (
          <span>
            <IconGlobe size={11} />{' '}
            <a href={basics.url} target="_blank" rel="noopener noreferrer" className="cv-link">
              {basics.url.replace(/^https?:\/\//, '')}
            </a>
          </span>
        )}
      </div>
    )
  }

  return (
    <div className={`cv-contacts ${layoutStyle === 'row' ? 'cv-contacts-row' : ''}`}>
      {basics.email && (
        <div className="cv-contact-item">
          <span className="cv-contact-icon"><IconMail size={11} /></span>
          <a href={`mailto:${basics.email}`} className="cv-link">{basics.email}</a>
        </div>
      )}
      {basics.phone && (
        <div className="cv-contact-item">
          <span className="cv-contact-icon"><IconPhone size={11} /></span>
          <span>{basics.phone}</span>
        </div>
      )}
      {locationStr && (
        <div className="cv-contact-item">
          <span className="cv-contact-icon"><IconMapPin size={11} /></span>
          <span>{locationStr}</span>
        </div>
      )}
      {basics.url && (
        <div className="cv-contact-item">
          <span className="cv-contact-icon"><IconGlobe size={11} /></span>
          <a href={basics.url} target="_blank" rel="noopener noreferrer" className="cv-link">
            {basics.url.replace(/^https?:\/\/(www\.)?/, '')}
          </a>
        </div>
      )}
      {basics.profiles && basics.profiles.map((prof, idx) => (
        <div key={idx} className="cv-contact-item">
          <span className="cv-contact-icon">{renderNetworkIcon(prof.network, 11)}</span>
          <a href={prof.url} target="_blank" rel="noopener noreferrer" className="cv-link">
            {prof.network}: {prof.username}
          </a>
        </div>
      ))}
    </div>
  )
}
