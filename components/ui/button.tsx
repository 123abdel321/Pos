import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Los mismos botones del ERP (.pv-btn) y de Portafolio Shop (.admin-btn)
const buttonVariants = cva(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 select-none focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer",
    {
        variants: {
            variant: {
                default: "border-primary bg-primary text-primary-foreground shadow-xs hover:border-primary-hover hover:bg-primary-hover",
                destructive: "border-destructive bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90",
                success: "border-success bg-success text-success-foreground shadow-xs hover:bg-success/90",
                outline: "border-input bg-card text-secondary-foreground shadow-xs hover:bg-surface-2 hover:text-foreground",
                peligro: "border-destructive-line bg-card text-destructive shadow-xs hover:bg-destructive-soft",
                secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/70",
                soft: "border-transparent bg-primary-soft text-primary hover:border-primary-line",
                ghost: "border-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                link: "border-transparent text-primary underline-offset-4 hover:underline",
            },
            size: {
                default: "h-9 px-3.5",
                sm: "h-8 rounded-md px-2.5 text-[13px]",
                lg: "h-11 px-5 text-[15px]",
                xl: "h-14 rounded-xl px-6 text-base",
                icon: "h-9 w-9",
                "icon-sm": "h-8 w-8 rounded-md",
            },
        },
        defaultVariants: {
            variant: "default",
            size: "default",
        },
    }
);

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
        VariantProps<typeof buttonVariants> {
    asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, asChild = false, ...props }, ref) => {
        const Comp = asChild ? Slot : "button";
        return (
            <Comp
                className={cn(buttonVariants({ variant, size, className }))}
                ref={ref}
                {...props}
            />
        );
    }
);
Button.displayName = "Button";

export { Button, buttonVariants };
