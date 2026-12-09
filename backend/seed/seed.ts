
import { PrismaClient, RoleName } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const ROLE_PERMISSIONS: Record<RoleName, [string, string][]> = {
  SUPER_ADMIN: [],
  HOSPITAL_ADMIN: [
    ["patients", "read"], ["patients", "create"],
    ["appointments", "read"], ["appointments", "create"],
    ["departments", "read"], ["departments", "create"],
    ["users", "read"], ["users", "create"],
    ["audit_logs", "read"],
    ["staff", "read"], ["staff", "create"],
    ["billing", "read"], ["billing", "create"],
    ["inventory", "read"], ["inventory", "create"],
    ["reports", "read"], ["ai_copilot", "read"],
    ["practitioners", "read"], ["practitioners", "create"],
    ["pharmacy", "read"], ["pharmacy", "create"],
    ["laboratory", "read"], ["laboratory", "create"],
    ["beds", "read"], ["beds", "create"],
    ["assets", "read"], ["assets", "create"],
    ["documents", "read"], ["documents", "create"],
    ["ai_rag", "read"], ["ai_rag", "create"],
    ["clinical_notes", "read"], ["clinical_notes", "create"],
    ["prescriptions", "read"], ["prescriptions", "create"],
    ["ai_ocr", "read"], ["ai_ocr", "create"],
  ],
  DOCTOR: [
    ["patients", "read"],
    ["appointments", "read"], ["appointments", "create"],
    ["clinical_notes", "read"], ["clinical_notes", "create"],
    ["prescriptions", "read"], ["prescriptions", "create"],
    ["ai_copilot", "read"], ["practitioners", "read"],
    ["laboratory", "read"], ["laboratory", "create"],
    ["ai_rag", "read"],
    ["ai_ocr", "read"], ["ai_ocr", "create"],
  ],
  NURSE: [
    ["patients", "read"], ["appointments", "read"],
    ["beds", "read"], ["beds", "create"],
    ["practitioners", "read"],
  ],
  RECEPTIONIST: [
    ["patients", "read"], ["patients", "create"],
    ["appointments", "read"], ["appointments", "create"],
    ["practitioners", "read"], ["beds", "read"],
    ["ai_ocr", "create"],
  ],
  PHARMACIST: [
    ["pharmacy", "read"], ["pharmacy", "create"],
    ["inventory", "read"], ["inventory", "create"],
  ],
  LAB_TECHNICIAN: [
    ["laboratory", "read"], ["laboratory", "create"],
    ["patients", "read"],
  ],
  ACCOUNTANT: [
    ["billing", "read"], ["billing", "create"],
    ["payments", "read"], ["payments", "create"],
    ["reports", "read"],
  ],
  PATIENT: [
    ["appointments", "read"], ["appointments", "create"],
  ],
};

async function main() {
  // Validate secure passwords before modifying the database.
  const superAdminSecret = process.env.SEED_SUPER_ADMIN_PASSWORD;
  const hospitalAdminSecret = process.env.SEED_HOSPITAL_ADMIN_PASSWORD;

  if (!superAdminSecret || !hospitalAdminSecret) {
    throw new Error(
      "SEED_SUPER_ADMIN_PASSWORD and SEED_HOSPITAL_ADMIN_PASSWORD must be configured."
    );
  }

  if (
    superAdminSecret.length < 16 ||
    hospitalAdminSecret.length < 16 ||
    Buffer.byteLength(superAdminSecret, "utf8") > 72 ||
    Buffer.byteLength(hospitalAdminSecret, "utf8") > 72
  ) {
    throw new Error(
      "Admin passwords must be at least 16 characters and no more than 72 UTF-8 bytes."
    );
  }

  if (superAdminSecret === hospitalAdminSecret) {
    throw new Error("Admin accounts must use different passwords.");
  }

  // Prevent accidental reuse of existing administrator accounts.
  const existingAdmins = await prisma.user.findMany({
    where: {
      email: {
        in: [
          "superadmin@b2world.dev",
          "admin@demo-hospital.dev",
        ],
      },
    },
    select: { id: true },
  });

  if (existingAdmins.length > 0) {
    throw new Error(
      "Seed administrator accounts already exist. Review existing accounts before proceeding."
    );
  }

  console.log("Seeding roles + permissions...");

  const roles: Record<string, { id: string }> = {};

  for (const name of Object.keys(ROLE_PERMISSIONS) as RoleName[]) {
    roles[name] = await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  for (const [roleName, perms] of Object.entries(ROLE_PERMISSIONS)) {
    for (const [resource, action] of perms) {
      const permission = await prisma.permission.upsert({
        where: {
          resource_action: { resource, action },
        },
        update: {},
        create: { resource, action },
      });

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: roles[roleName].id,
            permissionId: permission.id,
          },
        },
        update: {},
        create: {
          roleId: roles[roleName].id,
          permissionId: permission.id,
        },
      });
    }
  }

  console.log("Seeding platform super admin...");

  const superAdminPassword = await bcrypt.hash(
    superAdminSecret,
    12
  );

  await prisma.user.create({
    data: {
      email: "superadmin@b2world.dev",
      passwordHash: superAdminPassword,
      firstName: "Platform",
      lastName: "Admin",
      isSuperAdmin: true,
      status: "ACTIVE",
    },
  });

  console.log("Seeding demo organization + hospital...");

  const org = await prisma.organization.upsert({
    where: { slug: "demo-health-group" },
    update: {},
    create: {
      name: "Demo Health Group",
      slug: "demo-health-group",
    },
  });

  const hospital = await prisma.hospital.upsert({
    where: { code: "DEMO-01" },
    update: {},
    create: {
      organizationId: org.id,
      name: "Demo General Hospital",
      code: "DEMO-01",
    },
  });

  console.log("Seeding demo hospital admin...");

  const adminPassword = await bcrypt.hash(
    hospitalAdminSecret,
    12
  );

  const adminUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: "admin@demo-hospital.dev",
      passwordHash: adminPassword,
      firstName: "Demo",
      lastName: "Admin",
      status: "ACTIVE",
    },
  });

  await prisma.userHospital.upsert({
    where: {
      userId_hospitalId_roleId: {
        userId: adminUser.id,
        hospitalId: hospital.id,
        roleId: roles.HOSPITAL_ADMIN.id,
      },
    },
    update: {},
    create: {
      userId: adminUser.id,
      hospitalId: hospital.id,
      roleId: roles.HOSPITAL_ADMIN.id,
    },
  });

  await prisma.department.upsert({
    where: {
      hospitalId_code: {
        hospitalId: hospital.id,
        code: "GEN",
      },
    },
    update: {},
    create: {
      hospitalId: hospital.id,
      name: "General Medicine",
      code: "GEN",
    },
  });

  console.log("Database seeding completed successfully.");
  console.log("Super admin email: superadmin@b2world.dev");
  console.log("Hospital admin email: admin@demo-hospital.dev");
  console.log("Hospital code: DEMO-01");
  console.log("Passwords are not displayed for security.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
