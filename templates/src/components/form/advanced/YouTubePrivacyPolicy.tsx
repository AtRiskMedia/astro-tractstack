import type { CSSProperties } from 'react';

// The privacy statement YouTube's API Services Developer Policies (III.A.2) require
// of a site that uses YouTube API Services. One copy, shown on /privacy while a
// channel is connected and in StoryKeep where the owner accepts it. It carries its
// own inline styles because /privacy has no stylesheet and StoryKeep resets lists
// and headings.

const headingStyle: CSSProperties = {
  fontSize: '1.5em',
  fontWeight: 700,
  margin: '0.83em 0',
};
const subheadingStyle: CSSProperties = {
  fontSize: '1.17em',
  fontWeight: 700,
  margin: '1em 0',
};
const paragraphStyle: CSSProperties = { margin: '1em 0' };
const listStyle: CSSProperties = {
  listStyleType: 'disc',
  paddingLeft: '2.5em',
  margin: '1em 0',
};
const linkStyle: CSSProperties = { textDecoration: 'underline' };

interface YouTubePrivacyPolicyProps {
  // False where the surrounding dialog already shows the title.
  showHeading?: boolean;
}

export default function YouTubePrivacyPolicy({
  showHeading = true,
}: YouTubePrivacyPolicyProps) {
  return (
    <>
      {showHeading && <h2 style={headingStyle}>YouTube API Services</h2>}
      <p style={paragraphStyle}>
        This site uses YouTube API Services to show videos from the site owner's
        YouTube channel. Google's handling of data is described in the{' '}
        <a
          href="http://www.google.com/policies/privacy"
          target="_blank"
          rel="noopener noreferrer"
          style={linkStyle}
        >
          Google Privacy Policy
        </a>
        .
      </p>
      <h3 style={subheadingStyle}>What is accessed and stored</h3>
      <ul style={listStyle}>
        <li>
          The site owner connects their own YouTube channel to this site with
          read-only access. Through YouTube API Services this site reads and
          stores information about that channel, its videos and its playlists:
          the channel name and image; each video's title, description,
          thumbnail, publication date, duration and view counts; and each
          playlist's title, description, thumbnail, number of videos and the
          order of its videos.
        </li>
        <li>
          This site does not access, collect or store any information from
          visitors' YouTube or Google accounts through YouTube API Services.
        </li>
      </ul>
      <h3 style={subheadingStyle}>How it is used and shared</h3>
      <ul style={listStyle}>
        <li>
          The stored channel, video and playlist information is used only to
          list and present the channel's videos on this site, and is kept up to
          date with YouTube.
        </li>
        <li>
          It is not sold, and it is not shared with other parties beyond being
          shown on this site's pages.
        </li>
      </ul>
      <h3 style={subheadingStyle}>YouTube's player, cookies and advertising</h3>
      <ul style={listStyle}>
        <li>
          Videos play in YouTube's embedded player, which is served by YouTube.
          YouTube may show its own content in that player, including
          advertisements.
        </li>
        <li>
          When a page with an embedded player loads, and when a video plays,
          YouTube and Google may store and read cookies or similar technology on
          your device and collect information from your browser, under the
          Google Privacy Policy.
        </li>
      </ul>
      <h3 style={subheadingStyle}>Removing access and deleting data</h3>
      <ul style={listStyle}>
        <li>
          The site owner can disconnect the channel in this site's settings, and
          can also revoke this site's access on the{' '}
          <a
            href="https://security.google.com/settings/security/permissions"
            target="_blank"
            rel="noopener noreferrer"
            style={linkStyle}
          >
            Google security settings page
          </a>
          .
        </li>
        <li>
          When the site owner disconnects the channel, the stored channel, video
          and playlist information is deleted from this site immediately. If
          access is revoked on the Google security settings page instead, it is
          deleted within 30 days.
        </li>
      </ul>
      <p style={paragraphStyle}>
        For questions or complaints about these practices, contact the site
        owner using the contact details provided on this website.
      </p>
    </>
  );
}
