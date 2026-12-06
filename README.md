# Student Registry

A React student-registration and administration app with a Node.js/Express API and PostgreSQL. The API seeds the first 30 records from [DummyJSON users](https://dummyjson.com/users); new student records are stored in PostgreSQL.

## Run locally

Requirements: Node.js 20+ and PostgreSQL 13+ (or Docker).

1. Start a local PostgreSQL database with Docker Compose:

   ```powershell
   docker compose up -d
   ```

   Or create a database named `student_registry` with PostgreSQL installed locally.
2. Copy `Backend/.env.example` to `Backend/.env` and set `DATABASE_URL`. Copy `frontend/.env.example` to `frontend/.env`.
3. Install and start the API:

   ```powershell
   cd Backend
   npm install
   npm run dev
   ```

4. In another terminal, install and start React:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

Open the Vite URL (normally `http://localhost:5173`). Student registration is available immediately. To use the admin page, configure an Amazon Cognito user pool, a public app client with authorization-code + PKCE enabled, and an `Admins` user group. Set the Cognito issuer/client ID in `Backend/.env`, and the hosted UI domain/client ID/redirect and logout URLs in `frontend/.env`. Add the local frontend URL to the Cognito app client's allowed callback and sign-out URLs. The Node API validates Cognito access tokens and requires membership in the configured admin group for all admin operations.

## AWS layout

- **Amazon RDS for PostgreSQL** stores student records. S3 is suitable for profile image uploads, not for querying/updating student records.
- **Amazon API Gateway HTTP API** is the public API entry point. Configure a Cognito JWT authorizer on admin routes and stage/throttling limits for rate control.
- **Application Load Balancer (ALB)** distributes API traffic across Node.js containers on ECS Fargate. API Gateway is not itself a load balancer; connect it to the private ALB using an API Gateway VPC Link. Restrict ALB ingress to the VPC Link, and RDS ingress to the application security group.
- Run multiple API tasks across availability zones; configure health checks against `/api/health`. Keep database credentials in Secrets Manager and enable TLS for RDS connections (`DATABASE_SSL=true`).
- Allow the API's outbound access to `dummyjson.com` during first-time seeding, or import the 30 seed records during deployment.

The API currently serves `/api/students` for public registration and `/api/admin/students` for Cognito-protected listing, creation, editing, and deletion. Rate limits and the Gateway/ALB topology must be configured in AWS; they are not simulated in the local app.
