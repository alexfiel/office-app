import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { normalizeEmail } from "@/lib/user-admin";

export async function POST(req: Request) {
  try {
    const { name, email: rawEmail, password, designation } = await req.json();
    const email = typeof rawEmail === "string" ? normalizeEmail(rawEmail) : "";

    if (!name || !email || !password) {
      return NextResponse.json(
        { message: "Missing required fields." },
        { status: 400 }
      );
    }

    // Check if the user already exists
    // Case-insensitive: an account added in Admin → Users may differ only in capitals.
    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "User with this email already exists." },
        { status: 409 }
      );
    }

    // Hash the password securely
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create the new user
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        role: "USER", // Default role
        designation,
      },
    });

    return NextResponse.json(
      { message: "User created successfully", user: { id: user.id, name: user.name, email: user.email, designation: user.designation } },
      { status: 201 }
    );
  } catch (error) {
    console.error("Signup error:", error);
    return NextResponse.json(
      { message: "An error occurred during signup." },
      { status: 500 }
    );
  }
}
