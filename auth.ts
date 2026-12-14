import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcryptjs"
import { needsRecheck } from "@/lib/user-admin"

export const { auth, handlers, signIn, signOut } = NextAuth({
    session: { strategy: "jwt" },
    providers: [
        CredentialsProvider({
            name: 'Sign in',
            credentials: {
                email: { label: 'Email', type: 'email', placeholder: 'your-email@example.com' },
                password: { label: 'Password', type: 'password' }
            },
            async authorize(credentials) {
                if (!credentials?.email || !credentials?.password) return null;

                const user = await prisma.user.findUnique({
                    where: { email: credentials.email as string }
                });

                // Disabled accounts cannot sign in (Admin → Users).
                if (!user || !user.isActive) {
                    return null;
                }

                const isValidPassword = await bcrypt.compare(
                    credentials.password as string,
                    user.password
                );

                if (!isValidPassword) {
                    return null;
                }

                return {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    designation: user.designation,
                    mustChangePassword: user.mustChangePassword
                };
            }
        })
    ],
    pages: {
        signIn: '/login',
    },
    callbacks: {
        async jwt({ token, user, trigger }) {
            if (user) {
                token.id = user.id;
                token.role = (user as any).role;
                token.designation = (user as any).designation;
                token.mustChangePassword = (user as { mustChangePassword?: boolean }).mustChangePassword ?? false;
                token.checkedAt = Date.now();
                return token;
            }
            // Re-read the account at most once a minute (or when the page asks): a disabled account is
            // signed out, and role or forced password change apply without signing in again.
            if (token.id && (trigger === "update" || needsRecheck(token.checkedAt as number | undefined, Date.now()))) {
                const current = await prisma.user.findUnique({
                    where: { id: token.id as string },
                    select: { isActive: true, role: true, name: true, designation: true, mustChangePassword: true },
                });
                if (!current || !current.isActive) return null;
                token.role = current.role;
                token.name = current.name;
                token.designation = current.designation;
                token.mustChangePassword = current.mustChangePassword;
                token.checkedAt = Date.now();
            }
            return token;
        },
        async session({ session, token }) {
            if (session.user && token.id) {
                session.user.id = token.id as string;
                (session.user as any).role = token.role;
                (session.user as any).designation = token.designation;
                Object.assign(session.user, { mustChangePassword: token.mustChangePassword === true });
            }
            return session;
        }
    }
});

// @/actions/auth.ts
export const logout = async () => {
    // Using a relative path "/" ensures it redirects 
    // to whatever the current browser origin is.
    await signOut({ redirectTo: "/" })
}