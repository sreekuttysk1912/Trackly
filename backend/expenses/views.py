from rest_framework.authtoken.models import Token
from rest_framework.permissions import IsAuthenticated
from .models import (
    Expense,
    Group,
    GroupMember,
    GroupInvitation,
    UserSettings,
    UserProfile,
    Notification,
)


import secrets

import string

import json

import re


from datetime import datetime

from io import BytesIO



import pytesseract

from PIL import Image, ImageOps, UnidentifiedImageError



from django.conf import settings

from django.contrib.auth import authenticate

from django.contrib.auth.models import User

from django.core.mail import send_mail

from django.db import IntegrityError, transaction

from django.db.models import Q

from django.shortcuts import get_object_or_404



from rest_framework import status, viewsets

from rest_framework.decorators import api_view, permission_classes, action

from rest_framework.exceptions import ValidationError

from rest_framework.permissions import AllowAny

from rest_framework.response import Response

from rest_framework.parsers import MultiPartParser, FormParser



from .models import Expense, Group, GroupMember, GroupInvitation

from .serializers import (

    ExpenseSerializer,

    GroupSerializer,

    GroupMemberSerializer,

)





# ---------------- TESSERACT OCR CONFIGURATION ----------------

pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"



@api_view(["POST"])
@permission_classes([AllowAny])
def scan_receipt(request):
    """
    Scan a receipt with Tesseract OCR.
    Uses multiple image-processing methods to improve amount recognition.
    Does not create an expense automatically.
    """
    receipt = request.FILES.get("receipt") or request.FILES.get("image")

    if receipt is None:
        return Response(
            {"error": "Receipt image is required. Upload using 'receipt' or 'image'."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if receipt.size > 10 * 1024 * 1024:
        return Response(
            {"error": "Receipt image must be 10 MB or smaller."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    allowed_types = {
        "image/jpeg", "image/png", "image/webp",
        "image/bmp", "image/tiff",
    }

    if receipt.content_type not in allowed_types:
        return Response(
            {"error": "Upload a JPG, PNG, WEBP, BMP or TIFF image."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        with Image.open(receipt) as original:
            original.verify()

        receipt.seek(0)

        with Image.open(receipt) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")

        # Prepare different versions of the image.
        # Different versions may recognize digits differently.
        gray = ImageOps.grayscale(image)
        gray = ImageOps.autocontrast(gray)

        enlarged = gray.resize(
            (gray.width * 2, gray.height * 2),
            Image.Resampling.LANCZOS,
        )

        threshold = enlarged.point(
            lambda pixel: 255 if pixel > 165 else 0
        )

        image_versions = [
            ("original", image, "--oem 3 --psm 6"),
            ("grayscale", enlarged, "--oem 3 --psm 6"),
            ("threshold", threshold, "--oem 3 --psm 6"),
            ("sparse", enlarged, "--oem 3 --psm 11"),
        ]

        ocr_results = []

        for version_name, version_image, config in image_versions:
            try:
                text = pytesseract.image_to_string(
                    version_image,
                    lang="eng",
                    config=config,
                    timeout=30,
                )

                if text.strip():
                    ocr_results.append((version_name, text))

            except RuntimeError:
                print("OCR timed out for image version:", version_name)

        if not ocr_results:
            return Response(
                {"error": "Could not read the receipt. Try a clearer image."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Use the original image's text for the API response.
        extracted_text = next(
            (text for name, text in ocr_results if name == "original"),
            ocr_results[0][1],
        )

        print("========== OCR RESULTS ==========")
        for version_name, text in ocr_results:
            print(f"\n--- {version_name} ---\n{text}")
        print("========== END OCR RESULTS ==========")

    except UnidentifiedImageError:
        return Response(
            {"error": "The uploaded file is not a valid image."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    except pytesseract.TesseractNotFoundError:
        return Response(
            {"error": "Tesseract OCR was not found. Check its executable path."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    except Exception as exc:
        print("Receipt OCR error:", repr(exc))
        return Response(
            {"error": "Could not process this image. Try a clear JPG or PNG."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # ---------------- MERCHANT DETECTION ----------------

    lines = [
        line.strip()
        for line in extracted_text.splitlines()
        if line.strip()
    ]

    merchant = ""

    for line in lines[:5]:
        cleaned = re.sub(r"\s+", " ", line).strip()

        if (
            len(cleaned) >= 2
            and not re.search(
                r"\b(receipt|invoice|tax invoice|bill|cash memo)\b",
                cleaned,
                re.IGNORECASE,
            )
        ):
            merchant = cleaned[:150]
            break

    # ---------------- AMOUNT DETECTION ----------------

    amount_pattern = re.compile(
        r"(?<![\w.])"
        r"(?:₹|Rs\.?|INR)?\s*"
        r"(\d[\d,]*(?:\.\d{1,2})?)"
        r"(?![\w.])",
        re.IGNORECASE,
    )

    # Higher scores are given to labels that normally identify
    # the final amount paid rather than a subtotal.
    total_labels = [
        (100, re.compile(r"\bgrand\s*total\b", re.I)),
        (95, re.compile(r"\btotal\s*payable\b", re.I)),
        (95, re.compile(r"\bamount\s*payable\b", re.I)),
        (90, re.compile(r"\bnet\s*amount\b", re.I)),
        (90, re.compile(r"\binvoice\s*total\b", re.I)),
        (85, re.compile(r"\btotal\s*amount\b", re.I)),
        (85, re.compile(r"\bamount\s*paid\b", re.I)),
        (80, re.compile(r"\bbill\s*amount\b", re.I)),
        (75, re.compile(r"\bamount\s*due\b", re.I)),
        (75, re.compile(r"\bbalance\s*due\b", re.I)),
        (60, re.compile(r"(?<![\w])total(?![\w])", re.I)),
    ]

    def extract_amounts(text):
        values = []

        for match in amount_pattern.finditer(text):
            raw = match.group(1).replace(",", "")

            try:
                value = float(raw)
            except ValueError:
                continue

            if value > 0 and len(raw.replace(".", "")) <= 10:
                values.append(value)

        return values

    # Collect labelled total candidates from every OCR version.
    # Give additional weight to amounts repeatedly recognized
    # next to a strong total label.
    candidates = {}

    for version_name, text in ocr_results:
        version_lines = [
            line.strip()
            for line in text.splitlines()
            if line.strip()
        ]

        for index, line in enumerate(version_lines):
            label_score = max(
                (
                    score
                    for score, pattern in total_labels
                    if pattern.search(line)
                ),
                default=0,
            )

            if label_score == 0:
                continue

            values = extract_amounts(line)

            # Sometimes the label and amount appear on separate lines.
            if not values and index + 1 < len(version_lines):
                next_line = version_lines[index + 1]

                if not re.search(
                    r"\b(date|time|phone|mobile|invoice|bill\s*no|"
                    r"tax|gstin|cashier|change|discount|subtotal)\b",
                    next_line,
                    re.IGNORECASE,
                ):
                    values = extract_amounts(next_line)

            if not values:
                continue

            # The last number on a labelled total line is often
            # the amount, but all candidates are retained for scoring.
            for value in values:
                key = round(value, 2)

                if key not in candidates:
                    candidates[key] = {
                        "score": 0,
                        "count": 0,
                        "labels": set(),
                        "versions": set(),
                    }

                candidate = candidates[key]
                candidate["score"] += label_score
                candidate["count"] += 1
                candidate["labels"].add(label_score)
                candidate["versions"].add(version_name)

    total_amount = None

    if candidates:
        # Prefer strong total labels, repeated recognition, and
        # confirmation from different image-processing versions.
        best_amount = max(
            candidates,
            key=lambda value: (
                candidates[value]["score"]
                + 10 * (len(candidates[value]["versions"]) - 1)
                + 5 * (candidates[value]["count"] - 1),
                max(candidates[value]["labels"]),
            ),
        )

        total_amount = best_amount

        print("Amount candidates:", {
            str(amount): {
                "score": info["score"],
                "versions": sorted(info["versions"]),
                "labels": sorted(info["labels"]),
            }
            for amount, info in candidates.items()
        })
        print("Selected receipt amount:", total_amount)

   
    
    # ---------------- DATE DETECTION ----------------

    receipt_date = None

    date_exclude = re.compile(
        r"\b(expiry|expires|valid\s*until|due\s*date|"
        r"delivery\s*date|shipping\s*date|return\s*by|"
        r"best\s*before)\b",
        re.IGNORECASE,
    )

    date_patterns = [
        # YYYY-MM-DD or YYYY/MM/DD
        (
            r"\b(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\b",
            ["%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d"],
        ),
        # DD/MM/YYYY or DD/MM/YY
        (
            r"\b(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b",
            [
                "%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y",
                "%d-%m-%y", "%d/%m/%y", "%d.%m.%y",
            ],
        ),
        # 10 Oct 2026 or 10 October 2026
        (
            r"\b(\d{1,2}\s+"
            r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)"
            r"[a-z]*\s+\d{4})\b",
            ["%d %b %Y", "%d %B %Y"],
        ),
    ]

    labelled_date = re.compile(
        r"\b(date|bill\s*date|invoice\s*date|"
        r"receipt\s*date|purchase\s*date|transaction\s*date)\b",
        re.IGNORECASE,
    )

    date_candidates = []

    for line_index, line in enumerate(lines):
        if date_exclude.search(line):
            continue

        priority = 0 if labelled_date.search(line) else 1

        for pattern, formats in date_patterns:
            for match in re.finditer(pattern, line, re.IGNORECASE):
                date_text = match.group(1)
                parsed_date = None

                for date_format in formats:
                    try:
                        parsed_date = datetime.strptime(
                            date_text, date_format
                        ).date()
                        break
                    except ValueError:
                        continue

                if parsed_date:
                    date_candidates.append(
                        (priority, line_index, parsed_date)
                    )

    if date_candidates:
        date_candidates.sort(key=lambda item: (item[0], item[1]))
        receipt_date = date_candidates[0][2].isoformat()

    print("Detected receipt date:", receipt_date)

    return Response(
        {
            "message": (
                "Receipt scanned successfully. "
                "Review the extracted information before saving."
            ),
            "merchant": merchant,
            "amount": total_amount,
            "date": receipt_date,
            "raw_text": extracted_text,
            "expense_created": False,
        },
        status=status.HTTP_200_OK,
    )


# ---------------- REGISTER ----------------



@api_view(["POST"])

@permission_classes([AllowAny])

def register_user(request):

    name = str(request.data.get("name", "")).strip()

    email = str(request.data.get("email", "")).strip().lower()

    password = request.data.get("password", "")



    if not name or not email or not password:

        return Response(

            {"error": "Name, email and password are required."},

            status=status.HTTP_400_BAD_REQUEST,

        )



    if len(password) < 6:

        return Response(

            {"error": "Password must contain at least 6 characters."},

            status=status.HTTP_400_BAD_REQUEST,

        )



    if User.objects.filter(username__iexact=email).exists():

        return Response(

            {"error": "This email is already registered. Please log in."},

            status=status.HTTP_400_BAD_REQUEST,

        )



    try:

        with transaction.atomic():

            user = User.objects.create_user(

                username=email,

                email=email,

                password=password,

                first_name=name,

            )

    except IntegrityError:

        return Response(

            {"error": "Could not create the account. Please try again."},

            status=status.HTTP_400_BAD_REQUEST,

        )



    return Response(

        {

            "message": "Registration successful.",

            "user": {

                "id": user.id,

                "name": user.first_name,

                "email": user.email,

            },

        },

        status=status.HTTP_201_CREATED,

    )





# ---------------- LOGIN ----------------



@api_view(["POST"])

@permission_classes([AllowAny])

def login_user(request):

    email = str(request.data.get("email", "")).strip().lower()

    password = request.data.get("password", "")



    if not email or not password:

        return Response(

            {"error": "Email and password are required."},

            status=status.HTTP_400_BAD_REQUEST,

        )



    user = authenticate(username=email, password=password)



    if user is None:

        return Response(

            {"error": "Invalid email or password."},

            status=status.HTTP_401_UNAUTHORIZED,

        )



    token, created = Token.objects.get_or_create(user=user)
    return Response({
        "message": "Login successful.",
        "token": token.key,
        "user": {
            "id": user.id,
            "name": user.first_name,
            "email": user.email,
        },
    }, status=status.HTTP_200_OK)








# ---------------- EXPENSES ----------------



class ExpenseViewSet(viewsets.ModelViewSet):

    serializer_class = ExpenseSerializer



    def get_queryset(self):

        user_id = str(

            self.request.query_params.get("user_id", "")

        ).strip()



        if not user_id:

            return Expense.objects.none()



        return (

            Expense.objects.filter(

                Q(user_id=user_id)

                | Q(group__members__user_id=user_id)

            )

            .distinct()

            .order_by("-date")

        )



    def get_serializer_context(self):

        context = super().get_serializer_context()

        return context



    def perform_create(self, serializer):

        user_id = str(

            self.request.data.get("user_id", "")

        ).strip()



        if not user_id:

            raise ValidationError(

                {"user_id": "User ID is required."}

            )



        if not User.objects.filter(id=user_id).exists():

            raise ValidationError(

                {"user_id": "User account was not found."}

            )



        group = serializer.validated_data.get("group")

        split_between = serializer.validated_data.get("split_between", [])



        # Personal expenses do not need a group split.

        if group is None:

            serializer.save(

                user_id=user_id,

                split_between=[],

            )

            return



        # The expense creator must belong to the selected group.

        creator_member = GroupMember.objects.filter(

            group=group,

            user_id=user_id,

        ).first()



        if creator_member is None:

            raise ValidationError(

                {"group": "You must be a member of this group to add an expense."}

            )



        if not isinstance(split_between, list):

            raise ValidationError(

                {"split_between": "Selected members must be provided as a list of member IDs."}

            )



        # Convert IDs to integers and reject invalid values.

        try:

            selected_ids = list(dict.fromkeys(

                int(member_id) for member_id in split_between

            ))

        except (TypeError, ValueError):

            raise ValidationError(

                {"split_between": "One or more selected member IDs are invalid."}

            )



        # Every selected member must belong to this group.

        valid_ids = set(

            GroupMember.objects.filter(

                group=group,

                id__in=selected_ids,

            ).values_list("id", flat=True)

        )



        if set(selected_ids) != valid_ids:

            raise ValidationError(

                {"split_between": "All selected members must belong to the chosen group."}

            )



        serializer.save(

            user_id=user_id,

            split_between=selected_ids,

        )





# ---------------- GROUPS ----------------



class GroupViewSet(viewsets.ModelViewSet):

    serializer_class = GroupSerializer



    def get_queryset(self):

        user_id = str(

            self.request.query_params.get("user_id", "")

        ).strip()



        if not user_id:

            return Group.objects.none()



        group_ids = GroupMember.objects.filter(

            user_id=user_id

        ).values_list("group_id", flat=True)



        return Group.objects.filter(

            id__in=group_ids

        ).order_by("-created_at")



    def create(self, request, *args, **kwargs):

        name = str(request.data.get("name", "")).strip()

        description = str(

            request.data.get("description", "")

        ).strip()

        admin_name = str(

            request.data.get("admin_name", "")

        ).strip()

        admin_user_id = str(

            request.data.get("admin_user_id", "")

        ).strip()



        if not admin_user_id:

            return Response(

                {"error": "Admin user ID is required."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if not User.objects.filter(id=admin_user_id).exists():

            return Response(

                {"error": "Admin account was not found."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        try:

            budget = float(request.data.get("budget", 0))

            if budget < 0:

                raise ValueError

        except (TypeError, ValueError):

            return Response(

                {"error": "Budget must be a non-negative number."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if not name or not admin_name:

            return Response(

                {"error": "Group name and admin name are required."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        alphabet = string.ascii_uppercase + string.digits



        try:

            with transaction.atomic():

                code = None



                for _ in range(10):

                    candidate = "".join(

                        secrets.choice(alphabet) for _ in range(6)

                    )



                    if not Group.objects.filter(code=candidate).exists():

                        code = candidate

                        break



                if code is None:

                    return Response(

                        {"error": "Could not generate a group code."},

                        status=status.HTTP_503_SERVICE_UNAVAILABLE,

                    )



                group = Group.objects.create(

                    name=name,

                    description=description,

                    code=code,

                    budget=budget,

                )



                GroupMember.objects.create(

                    group=group,

                    name=admin_name,

                    user_id=admin_user_id,

                    role="Admin",

                )



        except IntegrityError:

            return Response(

                {"error": "Could not create the group. Please try again."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        return Response(

            GroupSerializer(group).data,

            status=status.HTTP_201_CREATED,

        )



    @action(detail=False, methods=["post"])

    def join(self, request):

        code = str(request.data.get("code", "")).strip().upper()

        name = str(request.data.get("name", "")).strip()

        user_id = str(request.data.get("user_id", "")).strip()



        if not code or not name or not user_id:

            return Response(

                {"error": "Group code, member name and user ID are required."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if not User.objects.filter(id=user_id).exists():

            return Response(

                {"error": "User account was not found."},

                status=status.HTTP_404_NOT_FOUND,

            )



        try:

            group = Group.objects.get(code=code)

        except Group.DoesNotExist:

            return Response(

                {"error": "Group not found. Check the group code."},

                status=status.HTTP_404_NOT_FOUND,

            )



        with transaction.atomic():

            members = GroupMember.objects.select_for_update().filter(

                group=group

            )



            if members.filter(user_id=user_id).exists():

                return Response(

                    {"error": "You are already a member of this group."},

                    status=status.HTTP_400_BAD_REQUEST,

                )



            if members.count() >= 10:

                return Response(

                    {"error": "This group already has 10 members."},

                    status=status.HTTP_400_BAD_REQUEST,

                )



            member = GroupMember.objects.create(

                group=group,

                name=name,

                user_id=user_id,

                role="Member",

            )



        return Response(

            {

                "message": "Successfully joined the group.",

                "member": GroupMemberSerializer(member).data,

                "group": GroupSerializer(group).data,

            },

            status=status.HTTP_201_CREATED,

        )



    @action(detail=True, methods=["patch"])

    def budget(self, request, pk=None):

        group = self.get_object()



        try:

            budget = float(request.data.get("budget"))

            if budget < 0:

                raise ValueError

        except (TypeError, ValueError):

            return Response(

                {"error": "Enter a valid non-negative budget."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        group.budget = budget

        group.save(update_fields=["budget"])



        return Response(GroupSerializer(group).data)



    @action(detail=True, methods=["post"], url_path="add-member")

    def add_member(self, request, pk=None):

        group = self.get_object()

        name = str(request.data.get("name", "")).strip()



        if not name:

            return Response(

                {"error": "Member name is required."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if group.members.count() >= 10:

            return Response(

                {"error": "Maximum 10 members allowed."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if group.members.filter(name__iexact=name).exists():

            return Response(

                {"error": "This member already exists."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        try:

            member = GroupMember.objects.create(

                group=group,

                name=name,

                role="Member",

            )

        except IntegrityError:

            return Response(

                {"error": "Could not add this member."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        return Response(

            {

                "id": member.id,

                "name": member.name,

                "role": member.role,

                "user_id": member.user_id,

            },

            status=status.HTTP_201_CREATED,

        )



    @action(

        detail=True,

        methods=["delete"],

        url_path="remove-member/(?P<member_id>[^/.]+)",

    )

    def remove_member(self, request, pk=None, member_id=None):

        group = self.get_object()



        try:

            member = group.members.get(id=member_id)

        except GroupMember.DoesNotExist:

            return Response(

                {"error": "Member not found."},

                status=status.HTTP_404_NOT_FOUND,

            )



        if member.role == "Admin":

            return Response(

                {"error": "The group admin cannot be removed."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        member.delete()



        return Response(

            {"message": "Member removed successfully."},

            status=status.HTTP_200_OK,

        )





# ---------------- GROUP INVITATIONS ----------------



class GroupInvitationViewSet(viewsets.GenericViewSet):

    queryset = GroupInvitation.objects.select_related("group").all()

    permission_classes = [AllowAny]



    @action(detail=False, methods=["post"], url_path="send")

    def send_invitation(self, request):

        group_id = request.data.get("group_id")

        email = str(request.data.get("email", "")).strip().lower()

        admin_user_id = str(

            request.data.get("admin_user_id", "")

        ).strip()



        if not group_id or not email or not admin_user_id:

            return Response(

                {"error": "Group ID, email and admin user ID are required."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        invited_user = User.objects.filter(email__iexact=email).first()



        if not invited_user:

            return Response(

                {"error": "This email is not registered on Trackly yet."},

                status=status.HTTP_404_NOT_FOUND,

            )



        group = get_object_or_404(Group, id=group_id)



        admin_member = group.members.filter(

            user_id=admin_user_id,

            role="Admin",

        ).first()



        if not admin_member:

            return Response(

                {"error": "Only the group admin can invite members."},

                status=status.HTTP_403_FORBIDDEN,

            )



        if group.members.filter(

            user_id=str(invited_user.id)

        ).exists():

            return Response(

                {"error": "This user is already a group member."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if group.members.count() >= 10:

            return Response(

                {"error": "This group already has 10 members."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        invitation, created = GroupInvitation.objects.get_or_create(

            group=group,

            invited_email=email,

            status="Pending",

            defaults={"invited_by_name": admin_member.name},

        )



        if not created:

            return Response(

                {"error": "A pending invitation already exists."},

                status=status.HTTP_400_BAD_REQUEST,

            )
        # Create an in-app notification for the invited user.
        invited_settings, _ = UserSettings.objects.get_or_create(
            user=invited_user
        )

        if invited_settings.notifications:
            Notification.objects.create(
                user=invited_user,
                title=f"New group invitation: {group.name}",
                message=(
                    f"{admin_member.name} invited you to join "
                    f"'{group.name}' on Trackly."
                ),
                notification_type="group_invitation",
            )

        # Send the invitation email.
        try:
            send_mail(
                subject=f"Invitation to join {group.name} on Trackly",
                message=(
                    f"Hello {invited_user.first_name or email},\n\n"
                    f"{admin_member.name} invited you to join "
                    f"'{group.name}' on Trackly.\n\n"
                    "Log in to Trackly to view and respond to the invitation."
                ),
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
                recipient_list=[email],
                fail_silently=False,
            )
        except Exception:
            return Response(
                {
                    "message": "Invitation saved, but the email could not be sent.",
                    "invitation_id": invitation.id,
                    "email_sent": False,
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(
            {
                "message": "Invitation sent successfully.",
                "invitation_id": invitation.id,
                "email_sent": True,
            },
            status=status.HTTP_201_CREATED,
        )




    @action(detail=False, methods=["get"], url_path="my")

    def my_invitations(self, request):

        email = str(

            request.query_params.get("email", "")

        ).strip().lower()



        if not email:

            return Response(

                {"error": "Email is required."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        invitations = self.get_queryset().filter(

            invited_email__iexact=email

        )



        data = [

            {

                "id": invitation.id,

                "group_id": invitation.group_id,

                "group_name": invitation.group.name,

                "group_code": invitation.group.code,

                "invited_by_name": invitation.invited_by_name,

                "invited_email": invitation.invited_email,

                "status": invitation.status,

                "created_at": invitation.created_at,

            }

            for invitation in invitations

        ]



        return Response(data)



    @action(detail=True, methods=["post"], url_path="respond")

    def respond(self, request, pk=None):

        invitation = get_object_or_404(GroupInvitation, pk=pk)



        email = str(request.data.get("email", "")).strip().lower()

        decision = str(

            request.data.get("decision", "")

        ).strip().lower()



        if email != invitation.invited_email.lower():

            return Response(

                {"error": "This invitation belongs to another email address."},

                status=status.HTTP_403_FORBIDDEN,

            )



        if decision not in ["accept", "reject"]:

            return Response(

                {"error": "Decision must be 'accept' or 'reject'."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        if invitation.status != "Pending":

            return Response(

                {"error": "This invitation has already been answered."},

                status=status.HTTP_400_BAD_REQUEST,

            )



        invited_user = User.objects.filter(

            email__iexact=email

        ).first()



        if not invited_user:

            return Response(

                {"error": "Trackly account not found."},

                status=status.HTTP_404_NOT_FOUND,

            )



        if decision == "reject":

            invitation.status = "Rejected"

            invitation.save(update_fields=["status"])



            return Response(

                {

                    "message": "Invitation rejected.",

                    "status": invitation.status,

                }

            )



        group = invitation.group



        with transaction.atomic():

            if group.members.count() >= 10:

                return Response(

                    {"error": "This group already has 10 members."},

                    status=status.HTTP_400_BAD_REQUEST,

                )



            if not group.members.filter(

                user_id=str(invited_user.id)

            ).exists():

                try:

                    GroupMember.objects.create(

                        group=group,

                        name=invited_user.first_name or invited_user.email,

                        user_id=str(invited_user.id),

                        role="Member",

                    )

                except IntegrityError:

                    return Response(

                        {"error": "Could not add you to the group."},

                        status=status.HTTP_400_BAD_REQUEST,

                    )



            invitation.status = "Accepted"

            invitation.save(update_fields=["status"])



        return Response(

            {

                "message": f"You joined {group.name}.",

                "status": invitation.status,

                "group": GroupSerializer(group).data,

            }

        )
@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def user_settings(request):
    settings_obj, created = UserSettings.objects.get_or_create(
        user=request.user
    )

    if request.method == "GET":
        return Response({
            "theme": settings_obj.theme,
            "notifications": settings_obj.notifications,
            "expense_alerts": settings_obj.expense_alerts,
            "budget_alerts": settings_obj.budget_alerts,
        })

    data = request.data

    theme = data.get("theme", settings_obj.theme)

    if theme not in ["light", "dark"]:
        return Response(
            {"error": "Theme must be light or dark."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    boolean_fields = [
        "notifications",
        "expense_alerts",
        "budget_alerts",
    ]

    for field in boolean_fields:
        if field in data and not isinstance(data[field], bool):
            return Response(
                {"error": f"{field} must be true or false."},
                status=status.HTTP_400_BAD_REQUEST,
            )

    settings_obj.theme = theme
    settings_obj.notifications = data.get(
        "notifications", settings_obj.notifications
    )
    settings_obj.expense_alerts = data.get(
        "expense_alerts", settings_obj.expense_alerts
    )
    settings_obj.budget_alerts = data.get(
        "budget_alerts", settings_obj.budget_alerts
    )

    settings_obj.save()

    return Response({
        "message": "Settings saved successfully.",
        "theme": settings_obj.theme,
        "notifications": settings_obj.notifications,
        "expense_alerts": settings_obj.expense_alerts,
        "budget_alerts": settings_obj.budget_alerts,
    })

    
@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def user_profile(request):
    user = request.user

    profile, created = UserProfile.objects.get_or_create(
        user=user
    )

    if request.method == "GET":
        return Response({
            "name": user.first_name or user.username,
            "email": user.email,
            "phone": profile.phone,
            "location": profile.location,
            "bio": profile.bio,
        })

    data = request.data

    name = data.get("name", user.first_name or user.username)
    email = data.get("email", user.email)
    phone = data.get("phone", profile.phone)
    location = data.get("location", profile.location)
    bio = data.get("bio", profile.bio)

    if not isinstance(name, str) or not name.strip():
        return Response(
            {"error": "Name is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not isinstance(email, str) or not email.strip():
        return Response(
            {"error": "Email is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not isinstance(phone, str):
        return Response(
            {"error": "Phone must be text."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not isinstance(location, str):
        return Response(
            {"error": "Location must be text."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not isinstance(bio, str) or len(bio) > 250:
        return Response(
            {"error": "Bio must be text with at most 250 characters."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    name = name.strip()
    email = email.strip()
    phone = phone.strip()
    location = location.strip()
    bio = bio.strip()

    if len(name) > 150 or len(email) > 254 or len(phone) > 20:
        return Response(
            {"error": "One or more profile fields are too long."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if User.objects.filter(email__iexact=email).exclude(
        pk=user.pk
    ).exists():
        return Response(
            {"error": "This email is already used by another account."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user.first_name = name
    user.email = email
    user.save(update_fields=["first_name", "email"])

    profile.phone = phone
    profile.location = location
    profile.bio = bio
    profile.save()

    return Response({
        "message": "Profile updated successfully.",
        "name": user.first_name,
        "email": user.email,
        "phone": profile.phone,
        "location": profile.location,
        "bio": profile.bio,
    })

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notifications_api(request):
    notifications = Notification.objects.filter(
        user=request.user
    ).order_by("-created_at")

    data = [
        {
            "id": item.id,
            "title": item.title,
            "message": item.message,
            "notification_type": item.notification_type,
            "is_read": item.is_read,
            "created_at": item.created_at,
        }
        for item in notifications
    ]

    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def check_budget_notification(request):
    """Create personal or group budget notifications without duplicates.

    Personal alerts go only to the authenticated user. Group alerts are sent
    to each registered group member whose notification and budget-alert
    preferences are enabled.
    """
    budget_type = str(request.data.get("budget_type", "personal")).strip().lower()

    if budget_type not in ("personal", "group"):
        return Response(
            {"error": "budget_type must be 'personal' or 'group'."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        budget = float(request.data.get("budget", 0))
        spent = float(request.data.get("spent", 0))
    except (TypeError, ValueError):
        return Response(
            {"error": "Budget and spent must be valid numbers."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    month = str(request.data.get("month", "")).strip()
    if (
        len(month) != 7
        or month[4] != "-"
        or not month[:4].isdigit()
        or not month[5:7].isdigit()
        or not 1 <= int(month[5:7]) <= 12
    ):
        return Response(
            {"error": "Month must use YYYY-MM format."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if budget <= 0 or spent <= budget:
        return Response({"created": False, "recipients": 0})

    if budget_type == "personal":
        recipients = [request.user]
        title = f"Monthly budget exceeded - {month}"
        notification_type = "budget_exceeded"
        exceeded_by = spent - budget
        message = (
            f"Your personal budget for {month} has been exceeded "
            f"by ₹{exceeded_by:,.2f}."
        )
    else:
        group_id = request.data.get("group_id")
        if not group_id:
            return Response(
                {"error": "group_id is required for group budget alerts."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            group = Group.objects.get(pk=group_id)
        except (Group.DoesNotExist, TypeError, ValueError):
            return Response(
                {"error": "Group not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Only a member of this group may trigger its group-budget alert.
        is_member = GroupMember.objects.filter(
            group=group, user_id=str(request.user.id)
        ).exists()
        if not is_member:
            return Response(
                {"error": "You are not a member of this group."},
                status=status.HTTP_403_FORBIDDEN,
            )

        member_user_ids = GroupMember.objects.filter(
            group=group
        ).exclude(user_id="").values_list("user_id", flat=True)
        recipients = list(User.objects.filter(id__in=member_user_ids).distinct())
        title = f"Group budget exceeded - {group.name} - {month} [Group {group.id}]"
        notification_type = "group_budget_exceeded"
        exceeded_by = spent - budget
        message = (
            f"The budget for your group '{group.name}' for {month} has been "
            f"exceeded by ₹{exceeded_by:,.2f}. Total group spending is "
            f"₹{spent:,.2f} against a budget of ₹{budget:,.2f}."
        )

    created_count = 0
    skipped_settings = 0
    for recipient in recipients:
        recipient_settings, _ = UserSettings.objects.get_or_create(user=recipient)
        if not recipient_settings.notifications or not recipient_settings.budget_alerts:
            skipped_settings += 1
            continue

        # The title includes the month (and group ID for group alerts), so
        # repeated Budget-page loads do not create duplicate notifications.
        existing = Notification.objects.filter(
            user=recipient,
            title=title,
            notification_type=notification_type,
        ).exists()
        if existing:
            continue

        Notification.objects.create(
            user=recipient,
            title=title,
            message=message,
            notification_type=notification_type,
        )
        created_count += 1

    return Response(
        {
            "created": created_count > 0,
            "created_count": created_count,
            "recipients_checked": len(recipients),
            "recipients_skipped_by_settings": skipped_settings,
            "message": (
                "Budget notifications processed."
                if created_count or recipients
                else "No registered group members were found."
            ),
        },
        status=status.HTTP_201_CREATED if created_count else status.HTTP_200_OK,
    )



@api_view(["POST"])
@permission_classes([IsAuthenticated])
def mark_notification_read(request, notification_id):
    notification = get_object_or_404(
        Notification,
        id=notification_id,
        user=request.user,
    )

    notification.is_read = True
    notification.save(update_fields=["is_read"])

    return Response({"message": "Notification marked as read."})
