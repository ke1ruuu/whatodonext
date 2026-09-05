import React from 'react';
import { GoalCategory } from '@/types';
import { 
  Code2, 
  Briefcase, 
  Activity, 
  PenTool, 
  BookOpen, 
  Sparkles,
  Target,
  LucideProps
} from 'lucide-react';

interface CategoryIconProps extends Omit<LucideProps, 'ref'> {
  category?: GoalCategory | string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({ category, className = 'w-4 h-4', ...props }) => {
  switch (category) {
    case 'tech':
      return <Code2 className={className} {...props} />;
    case 'business':
      return <Briefcase className={className} {...props} />;
    case 'health':
      return <Activity className={className} {...props} />;
    case 'writing':
      return <PenTool className={className} {...props} />;
    case 'learning':
      return <BookOpen className={className} {...props} />;
    case 'life':
      return <Sparkles className={className} {...props} />;
    default:
      return <Target className={className} {...props} />;
  }
};
