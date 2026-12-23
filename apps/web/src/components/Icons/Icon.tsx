import { Icons } from './Icons';
import styles from './Icon.module.scss';

const paths: Record<Icons, React.ReactNode> = {
  [Icons.Plus]: <path d="M12 5v14M5 12h14" />,
  [Icons.Pin]: (
    <>
      <path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z" />
      <circle cx="12" cy="11" r="2" />
    </>
  ),
  [Icons.Hash]: <path d="M9 4 7 20M17 4l-2 16M4 9h16M5 15h16" />,
  [Icons.Search]: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  [Icons.UserWithPlus]: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5" />
      <path d="M18 8v6M15 11h6" />
    </>
  ),
  [Icons.Microphone]: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8 21h8" />
    </>
  ),
  [Icons.MicrophoneOff]: (
    <>
      <path d="M9 9v2a3 3 0 0 0 4.6 2.5M15 11V6a3 3 0 0 0-5.7-1.3" />
      <path d="M6 11a6 6 0 0 0 9.6 4.8M18 11a6 6 0 0 1-.6 2.6M12 17v4M8 21h8" />
      <path d="m4 4 16 16" />
    </>
  ),
  [Icons.Headphones]: (
    <>
      <path d="M4 16v-4a8 8 0 0 1 16 0v4" />
      <rect x="3" y="14" width="4" height="6" rx="1.5" />
      <rect x="17" y="14" width="4" height="6" rx="1.5" />
    </>
  ),
  [Icons.HeadphonesOff]: (
    <>
      <path d="M4 16v-4a8 8 0 0 1 1.6-4.8M8.5 4.8A8 8 0 0 1 20 12v4" />
      <rect x="3" y="14" width="4" height="6" rx="1.5" />
      <path d="M21 17v-1.5a1.5 1.5 0 0 0-1.5-1.5H18M17 17v1.5a1.5 1.5 0 0 0 1.5 1.5" />
      <path d="m4 4 16 16" />
    </>
  ),
  [Icons.HangUp]: (
    <path d="M3 14.5v-2C3 10 7 8 12 8s9 2 9 4.5v2a1 1 0 0 1-1.2 1l-3-.6a1 1 0 0 1-.8-1V12a13 13 0 0 0-8 0v1.9a1 1 0 0 1-.8 1l-3 .6a1 1 0 0 1-1.2-1z" />
  ),
  [Icons.More]: (
    <>
      <circle cx="12" cy="5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1.25" fill="currentColor" stroke="none" />
    </>
  ),
  [Icons.Settings]: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  [Icons.ArrowLeft]: <path d="M19 12H5M12 19l-7-7 7-7" />,
  [Icons.Bell]: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
  [Icons.Image]: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5L5 20" />
    </>
  ),
  [Icons.Paperclip]: (
    <path d="m21 11.5-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" />
  ),
  [Icons.Close]: <path d="M18 6 6 18M6 6l12 12" />,
  [Icons.File]: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </>
  ),
  [Icons.Calendar]: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  [Icons.Clock]: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  [Icons.Users]: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5" />
      <path d="M16 5.5a3 3 0 0 1 0 5M17.5 14.7c1.6.6 2.6 2 3 4.3" />
    </>
  ),
  [Icons.ChevronLeft]: <path d="m15 18-6-6 6-6" />,
  [Icons.ChevronRight]: <path d="m9 18 6-6-6-6" />,
  [Icons.User]: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20c1-3.6 3.9-5.5 7.5-5.5s6.5 1.9 7.5 5.5" />
    </>
  ),
  [Icons.LogOut]: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </>
  ),
  [Icons.Lock]: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  [Icons.Shield]: (
    <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" />
  ),
  [Icons.Palette]: (
    <>
      <path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.9 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" />
      <circle cx="7.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  [Icons.Monitor]: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  [Icons.Smartphone]: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  [Icons.Pushpin]: (
    <>
      <path d="M9 4h6M10 4v5.5L7 13v2h10v-2l-3-3.5V4" />
      <path d="M12 15v6" />
    </>
  ),
  [Icons.ArrowDown]: <path d="M12 5v14M19 12l-7 7-7-7" />,
  [Icons.Trash]: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </>
  ),
  [Icons.Send]: <path d="M21 12 4 4l3 8-3 8zM7 12h14" />,
  [Icons.Play]: <path d="M7 4.5v15l12-7.5z" />,
};

type IconProps = {
  name: Icons;
};

export function Icon({ name }: IconProps): React.JSX.Element {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
