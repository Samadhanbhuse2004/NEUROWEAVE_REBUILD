import Link from 'next/link';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <nav className="site-footer-nav" aria-label="Legal and project links">
        <Link href="/privacy">Privacy &amp; data use</Link>
        <Link href="/terms">Terms of use</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/roadmap">Status &amp; roadmap</Link>
        <Link href="/team">About the team</Link>
      </nav>
      <p>
        NEUROWEAVE is an educational EEG research prototype, not a medical device.
        Do not upload identifiable patient data. Outputs are not for diagnosis or treatment decisions.
      </p>
    </footer>
  );
}
