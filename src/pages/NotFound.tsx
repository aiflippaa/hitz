import { Link } from 'react-router-dom';
import { actionButtonVariants } from '@/lib/buttonVariants';

const NotFound = () => {
  return (
    <div className="flex flex-col items-start gap-5 pt-10">
      <p className="kicker">404</p>
      <h1 className="font-display text-6xl uppercase leading-[0.9]">
        Page not
        <br />
        <span className="text-brick text-glow-brick">found.</span>
      </h1>
      <p className="text-[15px] text-muted-foreground">This link doesn't lead anywhere. The next rip does.</p>
      <Link to="/" className={actionButtonVariants({ tone: 'hit', size: 'lg' })}>
        Back to Live
      </Link>
    </div>
  );
};

export default NotFound;
