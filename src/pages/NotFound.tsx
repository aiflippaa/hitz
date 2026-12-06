import { Link } from 'react-router-dom';
import { actionButtonVariants } from '@/lib/buttonVariants';

const NotFound = () => {
  return (
    <div className="flex flex-col items-start gap-5 pt-10">
      <p className="kicker">404</p>
      <h1 className="font-display text-7xl uppercase leading-[0.88]">
        Total
        <br />
        <span className="text-brick text-glow-brick">brick.</span>
      </h1>
      <p className="text-[15px] text-muted-foreground">This page doesn't exist. The next rip does.</p>
      <Link to="/" className={actionButtonVariants({ tone: 'hit', size: 'lg' })}>
        Back to live rips
      </Link>
    </div>
  );
};

export default NotFound;
