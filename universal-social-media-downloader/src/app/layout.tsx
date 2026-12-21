import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
export const metadata: Metadata = { title:'SnapSave — Social Video Downloader', description:'Paste a public video link to download a video from your favorite social platforms.' };
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
