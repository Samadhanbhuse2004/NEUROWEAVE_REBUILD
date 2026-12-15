import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_completed_onboarding, require_csrf
from app.db.models import (
    AuditEvent,
    Organization,
    OrganizationMembership,
    User,
)
from app.db.session import get_db
from app.schemas.workspaces import OrganizationCreate, OrganizationMemberCreate

router = APIRouter(tags=["workspaces"])

ASSIGNABLE_ROLES = {"admin", "researcher", "technician", "reviewer"}


def _membership(
    db: Session, organization_id: int, user_id: int
) -> OrganizationMembership:
    membership = db.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == user_id,
        )
    )
    # Use 404 for non-members so organization existence is not disclosed.
    if membership is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    return membership


def _require_manager(
    db: Session, organization_id: int, user_id: int
) -> OrganizationMembership:
    membership = _membership(db, organization_id, user_id)
    if membership.role not in {"owner", "admin"}:
        raise HTTPException(
            status_code=403, detail="Owner or admin permission is required"
        )
    return membership


def _write_audit(
    db: Session,
    *,
    actor_user_id: int,
    organization_id: int | None,
    action: str,
    resource_type: str,
    resource_id: int | str | None = None,
    details: dict | None = None,
) -> None:
    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            organization_id=organization_id,
            action=action,
            resource_type=resource_type,
            resource_id=str(resource_id) if resource_id is not None else None,
            details_json=json.dumps(details or {}, sort_keys=True),
        )
    )


@router.get("/workspaces/me")
def get_my_workspaces(
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
):
    rows = db.execute(
        select(Organization, OrganizationMembership)
        .join(
            OrganizationMembership,
            OrganizationMembership.organization_id == Organization.id,
        )
        .where(OrganizationMembership.user_id == user.id)
        .order_by(Organization.name.asc(), Organization.id.asc())
    ).all()

    organizations = []
    for organization, membership in rows:
        member_count = db.scalar(
            select(func.count(OrganizationMembership.id)).where(
                OrganizationMembership.organization_id == organization.id
            )
        ) or 0
        organizations.append(
            {
                "id": organization.id,
                "name": organization.name,
                "role": membership.role,
                "member_count": member_count,
                "created_at": organization.created_at,
            }
        )

    return {
        "user_id": user.id,
        "email": user.email,
        "account_type": user.account_type,
        "organizations": organizations,
    }


@router.post("/organizations", status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
    _: None = Depends(require_csrf),
):
    if user.account_type != "researcher" or not user.onboarding_completed:
        raise HTTPException(
            status_code=403,
            detail="Only researcher accounts can create a lab workspace",
        )

    organization = Organization(
        name=payload.name,
        created_by_user_id=user.id,
    )
    db.add(organization)
    db.flush()
    db.add(
        OrganizationMembership(
            organization_id=organization.id,
            user_id=user.id,
            role="owner",
        )
    )
    _write_audit(
        db,
        actor_user_id=user.id,
        organization_id=organization.id,
        action="organization.created",
        resource_type="organization",
        resource_id=organization.id,
        details={"name": organization.name},
    )
    db.commit()
    db.refresh(organization)

    return {
        "id": organization.id,
        "name": organization.name,
        "role": "owner",
        "created_at": organization.created_at,
    }


@router.get("/organizations/{organization_id}/members")
def list_organization_members(
    organization_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
):
    _membership(db, organization_id, user.id)
    rows = db.execute(
        select(OrganizationMembership, User)
        .join(User, User.id == OrganizationMembership.user_id)
        .where(OrganizationMembership.organization_id == organization_id)
        .order_by(OrganizationMembership.created_at.asc(), User.id.asc())
    ).all()
    return {
        "members": [
            {
                "user_id": member.user_id,
                "email": member_user.email,
                "role": member.role,
                "joined_at": member.created_at,
            }
            for member, member_user in rows
        ]
    }


@router.post(
    "/organizations/{organization_id}/members",
    status_code=status.HTTP_201_CREATED,
)
def add_organization_member(
    organization_id: int,
    payload: OrganizationMemberCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
    _: None = Depends(require_csrf),
):
    actor_membership = _require_manager(db, organization_id, user.id)
    requested_role = payload.role

    if requested_role not in ASSIGNABLE_ROLES:
        raise HTTPException(status_code=422, detail="Invalid organization role")
    if actor_membership.role == "admin" and requested_role == "admin":
        raise HTTPException(
            status_code=403, detail="Only the organization owner can appoint admins"
        )

    email = str(payload.email).strip().lower()
    target = db.scalar(select(User).where(func.lower(User.email) == email))
    if target is None:
        raise HTTPException(
            status_code=404,
            detail="Account not found. The person must register before being added.",
        )
    if target.account_type != "researcher" or not target.onboarding_completed:
        raise HTTPException(
            status_code=400,
            detail="Only researcher accounts can join a lab workspace",
        )
    existing = db.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == target.id,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Account is already a member")

    membership = OrganizationMembership(
        organization_id=organization_id,
        user_id=target.id,
        role=requested_role,
    )
    db.add(membership)
    _write_audit(
        db,
        actor_user_id=user.id,
        organization_id=organization_id,
        action="organization.member_added",
        resource_type="user",
        resource_id=target.id,
        details={"role": requested_role},
    )
    db.commit()
    db.refresh(membership)

    return {
        "user_id": target.id,
        "email": target.email,
        "role": membership.role,
        "joined_at": membership.created_at,
    }


@router.delete(
    "/organizations/{organization_id}/members/{member_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_organization_member(
    organization_id: int,
    member_user_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
    _: None = Depends(require_csrf),
):
    actor = _require_manager(db, organization_id, user.id)
    target = _membership(db, organization_id, member_user_id)

    if target.role == "owner":
        raise HTTPException(status_code=409, detail="The organization owner cannot be removed")
    if actor.role == "admin" and target.role == "admin":
        raise HTTPException(
            status_code=403, detail="Only the owner can remove another admin"
        )

    _write_audit(
        db,
        actor_user_id=user.id,
        organization_id=organization_id,
        action="organization.member_removed",
        resource_type="user",
        resource_id=member_user_id,
        details={"previous_role": target.role},
    )
    db.delete(target)
    db.commit()
    return None




@router.post(
    "/organizations/{organization_id}/leave",
    status_code=status.HTTP_204_NO_CONTENT,
)
def leave_organization(
    organization_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
    _: None = Depends(require_csrf),
):
    membership = _membership(db, organization_id, user.id)
    if membership.role == "owner":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The owner must transfer ownership before leaving the lab",
        )
    _write_audit(
        db,
        actor_user_id=user.id,
        organization_id=organization_id,
        action="organization.member_left",
        resource_type="user",
        resource_id=user.id,
        details={"previous_role": membership.role},
    )
    db.delete(membership)
    db.commit()
    return None


@router.get("/organizations/{organization_id}/audit")
def list_organization_audit(
    organization_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
):
    _require_manager(db, organization_id, user.id)
    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.organization_id == organization_id)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .limit(100)
    ).all()
    return {
        "events": [
            {
                "id": event.id,
                "action": event.action,
                "resource_type": event.resource_type,
                "resource_id": event.resource_id,
                "details": json.loads(event.details_json or "{}"),
                "created_at": event.created_at,
            }
            for event in events
        ]
    }
